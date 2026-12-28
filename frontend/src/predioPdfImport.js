// Conservative local extraction of clearly labeled Quito predio identifiers.
// No network request, OCR, identity, address or ownership extraction.
// Exclude IRM percentages and measured areas, even when next to "predio".
const ID = '(\\d{3,15})(?!\\d|[.,]\\d|\\s*(?:%|m(?:2|²|\\b)))';
const labeled = new RegExp('(?:n(?:[úu]mero|[º°o.]*)\\s*(?:de\\s*)?(?:predio|predial)|n[_\\s-]*predio|predio\\s*(?:n[º°uú]mero|n[º°.]|#)?|predial\\s*n[º°.]?)\\s*[:#–-]?\\s*' + ID, 'gi');
const tableId = new RegExp('^' + ID + '(?:\\s+|$)', 'i');
const keyPattern = /(?:clave\s*catastral|clave\s*cata|c[oó]digo\s*catastral)\s*[:#–-]?\s*([\d-]{8,30})/i;

export function extractPredioCandidatesFromPages(pages) {
  const found = new Map();
  const warnings = [];
  for (const { page, lines } of pages) {
    let tableMode = false;
    for (const original of lines) {
      const line = String(original || '').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      if (/^(?:n(?:[úu]mero|[º°o.]*)\s*(?:de\s*)?predio|n[_\s-]*predio)\b/i.test(line) && !/\d{3,15}/.test(line)) {
        tableMode = true; continue;
      }
      const ids = [];
      labeled.lastIndex = 0;
      let match;
      while ((match = labeled.exec(line))) ids.push(match[1]);
      // Table-like exports: after an explicit header, accept an ID only if
      // the row begins with it, never a stray unrelated number in running text.
      if (!ids.length && tableMode) {
        const rowMatch = line.match(tableId);
        if (rowMatch) ids.push(rowMatch[1]);
        else if (/^(?:total|observaci[oó]n|resumen|firma|fecha)\b/i.test(line)) tableMode = false;
      }
      if (!ids.length) continue;
      const key = ids.length === 1 ? line.match(keyPattern)?.[1]?.replace(/-/g, '') || '' : '';
      for (const id of ids) {
        if (found.has(id)) continue;
        found.set(id, { n_predio: id, clave_cata: key, page, evidence: line.slice(0, 220) });
      }
    }
  }
  if (!found.size) warnings.push('No se encontró un número de predio explícito en el texto del PDF.');
  return { candidates: [...found.values()], warnings };
}

// The output most often has separate text spans for labels and values.
// Group within two points of the first baseline in the row. Rounding to
// a fixed grid can separate spans less than a point apart on a Quito IRM.
export function pdfTextLines(items) {
  const sorted = items.filter(item => item.str?.trim() && item.transform)
    .sort((a, b) => b.transform[5] - a.transform[5]);
  const rows = [];
  for (const item of sorted) {
    const last = rows.at(-1);
    if (last && last[0].transform[5] - item.transform[5] <= 2) last.push(item);
    else rows.push([item]);
  }
  return rows.map(row => row.sort((a, b) => a.transform[4] - b.transform[4]).map(item => item.str).join(' '));
}

export async function extractPredioCandidatesFromPdf(file) {
  if (!file || (file.type && file.type !== 'application/pdf' && !file.name?.toLowerCase().endsWith('.pdf'))) throw new Error('Selecciona un archivo PDF.');
  if (file.size > 15 * 1024 * 1024) throw new Error('El PDF supera el límite de 15 MB.');
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const document = await getDocument({ data: bytes }).promise;
  try {
    if (document.numPages > 100) throw new Error('Este importador admite hasta 100 páginas.');
    const pages = [];
    for (let n = 1; n <= document.numPages; n++) {
      const p = await document.getPage(n);
      const text = await p.getTextContent();
      const lines = pdfTextLines(text.items);
      pages.push({ page: n, lines });
    }
    const result = extractPredioCandidatesFromPages(pages);
    if (!pages.some(p => p.lines.length)) result.warnings.push('El documento parece escaneado: no se detectó texto seleccionable. Se requiere OCR o una lista editable.');
    return result;
  } finally { await document.destroy(); }
}
