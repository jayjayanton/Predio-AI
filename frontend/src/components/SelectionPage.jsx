import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Bookmark, Download, FileText, FolderOpen, ListPlus,
  Map as MapIcon, Search, Table2, Trash2, Upload, X
} from 'lucide-react';
import { COMPARISON_LIMIT, SELECTION_LIMIT, selectionCSV } from '../selection.js';
import { extractPredioCandidatesFromPdf } from '../predioPdfImport.js';
import { readTabularFile, suggestedHeader, candidatesFromColumn } from '../tabularImport.js';
import './SelectionPage.css';

const displayNumber = (value, suffix = '') => value == null || !Number.isFinite(Number(value)) ? 'Por consultar' : Number(value).toLocaleString('es-EC', { maximumFractionDigits: 2 }) + suffix;
const isPH = p => (p.tipo_propi || '').trim().toUpperCase() === 'PROPIEDAD HORIZONTAL';
const isImported = p => ['pdf', 'import'].includes(p.source);
const clean = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const rows = [
  ['Parroquia', p => p.parroquia || 'Por consultar'],
  ['Régimen de propiedad', p => p.tipo_propi || 'Por consultar'],
  ['Lote o lote matriz', p => displayNumber(p.area_terre, ' m²')],
  ['Terreno atribuido en propiedad horizontal', p => isPH(p) ? displayNumber(p.area_ter_1, ' m²') : isImported(p) ? 'Por consultar' : 'No aplica'],
  ['Construcción registrada', p => displayNumber(p.area_const, ' m²')],
  ['Frente registrado', p => displayNumber(p.frente, ' m')],
  ['Clasificación del suelo', p => p.zonificaci || 'Por consultar'],
  ['Clave catastral', p => p.clave_cata || 'Por consultar'],
];

function ImportList({ records, onImport, onCancel, onTerritory }) {
  const [mode, setMode] = useState('numbers');
  const [paste, setPaste] = useState('');
  const [sheets, setSheets] = useState([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [column, setColumn] = useState(0);
  const [fileName, setFileName] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [chosen, setChosen] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const fileInput = useRef(null);
  const remaining = SELECTION_LIMIT - records.length;
  const existing = new Set(records.map(p => p.n_predio));
  const table = sheets[sheetIndex]?.rows;
  const columnCount = table ? Math.max(1, ...table.slice(0, 100).map(row => row?.length || 0)) : 0;
  const newIds = candidates.filter(p => !existing.has(p.n_predio)).map(p => p.n_predio);

  function clearPreview() {
    setError(''); setWarnings([]); setCandidates([]); setChosen([]);
  }
  function resetFile() {
    clearPreview(); setFileName(''); setSheets([]); setSheetIndex(0);
  }
  function review(found, notes = []) {
    const unique = new Map();
    for (const item of found) {
      const id = String(item.n_predio);
      if (/^\d{3,15}$/.test(id) && !unique.has(id)) unique.set(id, { ...item, n_predio: id });
    }
    if (!unique.size) {
      setError(notes.join(' ') || 'No encontramos números de predio. Revisa el formato y vuelve a intentar.');
      return;
    }
    const list = [...unique.values()].slice(0, 200);
    setCandidates(list);
    setChosen(list.filter(p => !existing.has(p.n_predio)).slice(0, remaining).map(p => p.n_predio));
    setError('');
    setWarnings(unique.size > list.length ? [...notes, 'Se muestran los primeros 200 números distintos.'] : notes);
  }
  function handlePaste() {
    const lines = paste.split(/[\n,;]+/).map(t => t.trim()).filter(Boolean);
    const found = lines.map(t => ({ n_predio: t.match(/^(?:predio\s*[:#-]?\s*)?(\d{3,15})$/i)?.[1] || '' })).filter(t => t.n_predio);
    if (!found.length) { setError('Escribe un número de predio de 3 a 15 dígitos por línea.'); return; }
    review(found, found.length < lines.length ? ['Omitimos las entradas que no tienen un número de predio válido.'] : []);
  }
  function configureSheet(items, index) {
    const hint = suggestedHeader(items[index].rows);
    setSheetIndex(index); setHeaderRow(hint.row); setColumn(hint.col);
    clearPreview();
  }
  async function handleFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    resetFile(); setReading(true); setFileName(file.name);
    try {
      if (/\.pdf$/i.test(file.name)) {
        const result = await extractPredioCandidatesFromPdf(file);
        review(result.candidates, result.warnings);
      } else {
        // Excel can omit empty rows. Keep their original indices for the preview.
        const items = (await readTabularFile(file)).filter(s => s.rows.length).map(s => ({
          ...s, rows: Array.from(s.rows, row => row || [])
        }));
        if (!items.length) throw new Error('El archivo no contiene tablas con datos legibles.');
        setSheets(items); configureSheet(items, 0);
      }
    } catch (ex) {
      setError(ex?.message || 'No se pudo leer el archivo. Prueba con una lista de números.');
    } finally { setReading(false); }
  }
  function previewColumn() {
    const result = candidatesFromColumn(table, headerRow, column);
    if (!result.candidates.length) {
      setError('Revisa la fila de encabezados y la columna. No se detectaron números de predio válidos.');
      return;
    }
    review(result.candidates, result.warnings);
  }
  function save() {
    onImport(candidates.filter(p => chosen.includes(p.n_predio))
      .map(p => ({ n_predio: p.n_predio, clave_cata: p.clave_cata || '', source: mode === 'file' && /\.pdf$/i.test(fileName) ? 'pdf' : 'import' })));
  }

  return <section className="sp-box sp-import" aria-labelledby="sp-import-title">
    <div className="sp-line">
      <h2 id="sp-import-title">Agregar por número de predio</h2>
      <button type="button" className="sp-icon" onClick={onCancel} aria-label="Cerrar importación"><X/></button>
    </div>
    {candidates.length > 0 ? <>
      <p>{fileName || 'Lista escrita'} · {candidates.length} {candidates.length === 1 ? 'número encontrado' : 'números encontrados'}{candidates.length > newIds.length && ` · ${candidates.length - newIds.length} en tu lista`}</p>
      <p>{!newIds.length ? 'Ya guardaste todos estos predios.' : newIds.length > remaining ? `Puedes agregar hasta ${remaining}. Revisa la selección antes de guardar.` : 'Revisa los números antes de guardar.'}</p>
      {warnings.map((warning, i) => <p key={i}>{warning}</p>)}
      {newIds.length > 0 && <button type="button" className="sp-text" onClick={() => setChosen(chosen.length ? [] : newIds.slice(0, remaining))}>
        {chosen.length ? 'Desmarcar todos' : 'Seleccionar disponibles'}
      </button>}
      <div className="sp-candidates">{candidates.map(p => {
        const exists = existing.has(p.n_predio);
        const picked = chosen.includes(p.n_predio);
        return <label key={p.n_predio} className="sp-check">
          <input type="checkbox" disabled={exists || (!picked && chosen.length >= remaining)} checked={!exists && picked}
            onChange={e => setChosen(e.target.checked ? [...chosen, p.n_predio] : chosen.filter(id => id !== p.n_predio))}/>
          <span><strong>{p.n_predio}</strong>
            <small>{exists ? 'Ya guardado' : p.page ? 'Página ' + p.page : p.row ? 'Fila ' + p.row : ''}{p.clave_cata && ' · Clave ' + p.clave_cata}</small>
          </span>
        </label>;
      })}</div>
      <div className="sp-actions">
        <button type="button" className="sp-primary" onClick={save} disabled={!chosen.length}>Guardar {chosen.length} {chosen.length === 1 ? 'predio' : 'predios'}</button>
        <button type="button" onClick={clearPreview}>{table ? 'Cambiar columna' : mode === 'file' ? 'Elegir otro archivo' : 'Editar números'}</button>
      </div>
    </> : <>
      <div className="sp-modes" role="group" aria-label="Forma de agregar predios">
        {[['numbers', 'Escribir o pegar'], ['file', 'Importar archivo']].map(([key, label]) =>
          <button key={key} type="button" aria-pressed={mode === key} disabled={reading} onClick={() => {
            if (key !== mode) { resetFile(); setMode(key); }
          }}>{label}</button>)}
      </div>
      {mode === 'numbers' ? <>
        <label htmlFor="sp-numbers">Un número por línea</label>
        <textarea id="sp-numbers" rows={4} placeholder={'123456\n987654'} value={paste} onChange={e => { setPaste(e.target.value); setError(''); }}/>
        <button type="button" className="sp-primary" onClick={handlePaste} disabled={!paste.trim()}>Revisar lista <ArrowRight/></button>
      </> : <>
        <p>Solo se extraen números de predio y claves disponibles. El archivo se lee en este navegador y no se guarda.</p>
        <div className="sp-actions">
          <input ref={fileInput} hidden aria-label="Archivo con números de predio" type="file" accept=".csv,.xlsx,.docx,.pdf" onChange={handleFile} disabled={reading}/>
          <button type="button" onClick={() => fileInput.current.click()} disabled={reading}><Upload/>{fileName ? 'Cambiar archivo' : 'Elegir archivo'}</button>
          <small>{fileName || 'CSV, Excel (.xlsx), Word (.docx) o PDF con texto · 15 MB máximo'}</small>
        </div>
        {reading && <p role="status">Leyendo el archivo…</p>}
        {table && <>
          <p>Verifica el encabezado y la columna del número de predio. Un código catastral identifica un campo diferente.</p>
          <div className="sp-config">
            {sheets.length > 1 && <label>Tabla u hoja<select value={sheetIndex} onChange={e => configureSheet(sheets, Number(e.target.value))}>
              {sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
            </select></label>}
            <label>Fila de encabezados<select value={headerRow} onChange={e => {
              const index = Number(e.target.value);
              clearPreview(); setHeaderRow(index); setColumn(suggestedHeader([table[index]]).col);
            }}>
              {table.slice(0, 30).map((row, i) => <option key={i} value={i}>{i + 1} · {row.filter(Boolean).slice(0, 3).join(' · ').slice(0, 95) || 'Sin texto'}</option>)}
            </select></label>
            <label>Columna de predio<select value={column} onChange={e => { clearPreview(); setColumn(Number(e.target.value)); }}>
              {Array.from({ length: columnCount }, (_, i) => <option key={i} value={i}>{i + 1} · {String(table[headerRow]?.[i] || 'Sin encabezado').slice(0, 75)}</option>)}
            </select></label>
          </div>
          <div className="sp-sample"><strong>Vista previa de la columna</strong>
            <span>{table.slice(headerRow + 1, headerRow + 7).map(row => String(row[column] ?? '').slice(0, 65) || 'Vacío').join(' · ') || 'Sin filas de datos'}</span>
          </div>
          <button type="button" className="sp-primary" onClick={previewColumn}>Revisar números <ArrowRight/></button>
        </>}
        {!table && <small>El PDF debe tener texto seleccionable y un máximo de 100 páginas.</small>}
        {onTerritory && <button type="button" className="sp-text" onClick={onTerritory}>Para evaluar un terreno, abre Análisis de IRM <ArrowRight/></button>}
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function SelectionPage({ records, onExplore, onTerritory, onOpen, onRemove, onImport, onIrmReview, onEnrich, loading, error, storageAvailable }) {
  const [comparison, setComparison] = useState([]);
  const [adding, setAdding] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState('');
  const [enrichResult, setEnrichResult] = useState('');
  const [attempted, setAttempted] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [removeId, setRemoveId] = useState(null);
  const compareDialog = useRef(null);
  const visible = useMemo(() => records.filter(p =>
    (statusFilter === 'all' || (statusFilter === 'pending' ? p.irmReview !== 'manual_reviewed' : p.irmReview === 'manual_reviewed')) &&
    [p.n_predio, p.clave_cata, p.parroquia].some(value => clean(value).includes(clean(search)))
  ), [records, search, statusFilter]);
  const compareRecords = comparison.map(id => records.find(p => p.n_predio === id)).filter(Boolean);
  const imported = records.filter(isImported);
  const pending = records.filter(p => p.irmReview !== 'manual_reviewed').length;
  const full = records.length >= SELECTION_LIMIT;
  function clearFilters() { setSearch(''); setStatusFilter('all'); }
  function save(items) {
    onImport(items); setAdding(false); clearFilters(); setEnrichResult('');
  }
  function remove(id) {
    onRemove(id); setRemoveId(null); setComparison(old => old.filter(item => item !== id));
    if (records.length === 1) { clearFilters(); setEnrichResult(''); }
  }
  function exportCSV() {
    const url = URL.createObjectURL(new Blob([selectionCSV(records)], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'PredioAI-cartera-predios.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function fillMunicipalData() {
    // Keep failed lookups from blocking the rest of a long list.
    const unseen = imported.filter(p => !attempted.includes(p.n_predio));
    const ids = (unseen.length ? unseen : imported).slice(0, 10).map(p => p.n_predio);
    if (!ids.length || enriching) return;
    setEnriching(true); setEnrichResult(''); setEnrichProgress('');
    try {
      const result = await onEnrich(ids, setEnrichProgress);
      setAttempted(unseen.length ? [...attempted, ...ids] : ids);
      setEnrichResult(`${result.updated} ${result.updated === 1 ? 'ficha actualizada' : 'fichas actualizadas'}` + (result.failed ? ` · ${result.failed} sin confirmar` : ''));
    } catch {
      setEnrichResult('No se completó la consulta. Puedes volver a intentarlo.');
    } finally { setEnriching(false); setEnrichProgress(''); }
  }

  return <section className="saved-page" aria-labelledby="selection-title">
    <div className="sp-line sp-heading">
      <div>
        <h1 id="selection-title">Predios guardados</h1>
        <p>{records.length ? `${records.length} de ${SELECTION_LIMIT} · ` : ''}{storageAvailable ? 'Esta lista se guarda en este navegador.' : 'La lista solo estará disponible durante esta sesión.'}</p>
      </div>
      {!!records.length && <div className="sp-actions">
        <button type="button" onClick={exportCSV}><Download/>Exportar CSV</button>
        <button type="button" onClick={onExplore}><MapIcon/>Explorar mapa</button>
        {!adding && <button type="button" className="sp-primary" onClick={() => setAdding(true)} disabled={full}><ListPlus/>Agregar predios</button>}
      </div>}
    </div>

    {full && <p role="status">Alcanzaste el límite de {SELECTION_LIMIT} predios. Quita uno para guardar otro.</p>}
    {adding && <ImportList records={records} onCancel={() => setAdding(false)} onImport={save} onTerritory={onTerritory}/>}
    {error && <p role="alert">{error}</p>}
    {!records.length && !adding && <div className="sp-box sp-empty">
      <span className="sp-bookmark"><Bookmark size={30}/></span>
      <h2>Guarda tu primer predio</h2>
      <p>Encuentra un terreno en el mapa o agrega su número. Después podrás abrir su ficha y compararlo con otros.</p>
      <div className="sp-actions">
        <button type="button" className="sp-primary" onClick={onExplore}><MapIcon/>Explorar mapa</button>
        <button type="button" onClick={() => setAdding(true)}><ListPlus/>Agregar por número</button>
      </div>
    </div>}
    {!!records.length && <>
      {(imported.length > 0 || enrichProgress || enrichResult) && <div className="sp-line sp-notice">
        <div role="status">
          {enriching ? (enrichProgress || 'Consultando el catastro…') : <>
            {enrichResult && <strong>{enrichResult}</strong>}
            {!!imported.length && <p>{imported.length === 1 ? 'Falta consultar un predio importado.' : `Falta consultar ${imported.length} predios importados.`} Obtén las áreas, las parroquias y otros datos del catastro.</p>}
          </>}
        </div>
        {!!imported.length && <button type="button" onClick={fillMunicipalData} disabled={enriching}>Completar datos municipales{imported.length > 10 && ' (10 por vez)'}</button>}
      </div>}

      <div className="sp-box sp-list">
        <div className="sp-line sp-controls">
          <label className="sp-search"><Search size={18}/><input aria-label="Buscar predios guardados" type="search" placeholder="Número, clave o parroquia" value={search} onChange={e => setSearch(e.target.value)}/></label>
          <select aria-label="Revisión manual del IRM" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">Todos los IRM</option>
            <option value="pending">Por revisar ({pending})</option>
            <option value="reviewed">Revisados ({records.length - pending})</option>
          </select>
          <button type="button" className={comparison.length ? 'sp-primary' : ''} disabled={!comparison.length} onClick={() => compareDialog.current.showModal()}>
            <Table2/>Comparar {comparison.length} de {COMPARISON_LIMIT}
          </button>
        </div>
        {comparison.length > 0 && <div className="sp-line sp-picked">
          <span>Predios seleccionados · {comparison.join(', ')}</span>
          <button type="button" className="sp-text" onClick={() => setComparison([])}>Desmarcar todos</button>
        </div>}
        {!visible.length && <div className="sp-empty"><p>No hay predios para esta búsqueda.</p><button type="button" onClick={clearFilters}>Quitar filtros</button></div>}
        {visible.length > 0 && <ul className="sp-records">
          {visible.map(p => {
            const selected = comparison.includes(p.n_predio);
            const reviewed = p.irmReview === 'manual_reviewed';
            return <li key={p.n_predio} className={selected ? 'sp-highlight' : ''}>
              <div className="sp-record">
                <strong>Predio {p.n_predio}</strong>
                <small>{p.parroquia || (isImported(p) ? 'Importado · por consultar' : 'Sin parroquia registrada')}{p.clave_cata && ' · Clave ' + p.clave_cata}</small>
              </div>
              <label className="sp-check"><input aria-label={`Comparar predio ${p.n_predio}`} type="checkbox" checked={selected} disabled={!selected && comparison.length >= COMPARISON_LIMIT}
                onChange={e => setComparison(e.target.checked ? [...comparison, p.n_predio] : comparison.filter(id => id !== p.n_predio))}/>Comparar</label>
              <label className="sp-check"><input type="checkbox" aria-label={`Marcar IRM del predio ${p.n_predio} como revisado`} checked={reviewed} onChange={e => onIrmReview(p.n_predio, e.target.checked)}/>IRM revisado</label>
              <div className="sp-actions">
                {removeId === p.n_predio ? <>
                  <strong>¿Quitar?</strong>
                  <button type="button" className="sp-danger" onClick={() => remove(p.n_predio)}>Sí</button>
                  <button type="button" onClick={() => setRemoveId(null)}>Cancelar</button>
                </> : <>
                  <button type="button" disabled={loading} onClick={() => onOpen(p.n_predio)} aria-label={`Abrir ficha e IRM del predio ${p.n_predio}`}><FolderOpen/>Abrir ficha</button>
                  <button type="button" className="sp-icon" onClick={() => setRemoveId(p.n_predio)} aria-label={`Quitar predio ${p.n_predio}`}><Trash2/></button>
                </>}
              </div>
            </li>;
          })}
        </ul>}
        <small className="sp-hint">Marca «IRM revisado» cuando hayas leído el documento. Esta marca personal no implica validación municipal.</small>
      </div>
      <dialog className="sp-comparison" ref={compareDialog} aria-labelledby="sp-compare-heading">
        <div className="sp-line"><h2 id="sp-compare-heading">Comparación de predios</h2><button className="sp-icon" type="button" onClick={() => compareDialog.current.close()} aria-label="Cerrar comparación"><X/></button></div>
        <div className="sp-scroll" tabIndex={0} role="region" aria-label="Datos de los predios seleccionados">
          <table>
            <thead><tr><th scope="col">Datos guardados</th>{compareRecords.map(p => <th scope="col" key={p.n_predio}>Predio {p.n_predio}</th>)}</tr></thead>
            <tbody>{rows.map(([label, render]) => <tr key={label}><th scope="row">{label}</th>{compareRecords.map(p => <td key={p.n_predio}>{render(p)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p>Abre cada ficha para consultar la información municipal vigente.</p>
      </dialog>
    </>}
    {onTerritory && !adding && <div className="sp-line sp-territory">
      <div><FileText size={22}/><div><strong>¿Ya tienes un IRM en PDF?</strong><p>Analiza el terreno y descarga un informe de prefactibilidad.</p></div></div>
      <button className="sp-text" type="button" onClick={onTerritory}>Análisis de IRM <ArrowRight/></button>
    </div>}
  </section>;
}
