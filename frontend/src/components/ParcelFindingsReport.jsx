import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {PLANNING_FIELDS, buildPlanningRequest, candidateField, extensionGeometryKey, parcelIdentifier,
  plannerContextKey, planningIdentity, polygonArea, selectedParcelGeometry, usableFootprint} from '../footprintPlanning.js';
import {hasPartialExtraction} from '../drawingExtraction.js';
import {formatDrawingNumber} from '../measurementPresentation.js';
import './ParcelFindingsReport.css';

const metric = (value, unit) => value == null || value === '' || !Number.isFinite(Number(value))
  ? null : [formatDrawingNumber(Number(value)), unit].filter(Boolean).join(' ');
const checkStatus = {within_reviewed_limits: 'Dentro del límite revisado', conflict: 'Conflicto detectado', pending: 'Por revisar'};

// A saved result can outlive its request while a new placement, scale, IRM or
// extension is being assessed. Only print results for exactly the current inputs.
function currentAssessment({planning, drawing, parcel, properties, drawingIrm}) {
  const {snapshot, placement} = planning || {};
  if (!placement?.resultRecord || !usableFootprint(snapshot)) return null;
  const geometry = selectedParcelGeometry(parcel, properties);
  if (placement.contextKey !== plannerContextKey(snapshot, geometry, drawingIrm, properties)
      || placement.extensionKey !== extensionGeometryKey(snapshot)) return null;
  const {request} = buildPlanningRequest({snapshot, geometry, properties, blueprint: drawing, irm: drawingIrm, draft: placement.draft});
  return request && placement.resultRecord.key === JSON.stringify(request) ? placement.resultRecord.value : null;
}

function extractedIrmRows(document) {
  return PLANNING_FIELDS.flatMap(field => {
    const {text, page} = candidateField(document, field.key);
    if (text === '') return [];
    return [[field.label, [metric(text, field.unit), page && 'pág. ' + page].filter(Boolean).join(' · ')]];
  });
}

function prepareReport(input) {
  const {properties, parcelIrm, parcelIrmName, parcelIrmError, parcelIrmReviewed, drawing, drawingIrm, planning, selections} = input;
  const date = new Intl.DateTimeFormat('es-EC', {dateStyle: 'long', timeZone: 'America/Guayaquil'}).format(new Date());
  const identifier = parcelIdentifier(properties);
  const subject = drawing?.is_example ? 'Ejemplo ficticio · Sin predio asociado'
    : identifier ? 'Predio ' + identifier : 'Plano sin predio vinculado';
  const findings = [], pending = [], municipal = [], measurements = [];
  const result = currentAssessment(input);
  const checks = result?.checks || [];
  if (properties) {
    const horizontal = String(properties.tipo_propi || '').trim().toUpperCase() === 'PROPIEDAD HORIZONTAL';
    const rawArea = horizontal ? properties.area_ter_1 : properties.area_terre;
    const area = Number(rawArea) > 0 ? metric(rawArea, 'm²') : null;
    municipal.push(['Catastro municipal de Quito', [identifier && 'Predio ' + identifier, properties.parroquia, properties.tipo_propi].filter(Boolean).join(' · ')]);
    if (area) findings.push(horizontal ? 'El catastro atribuye ' + area + ' a esta unidad en propiedad horizontal.'
      : 'El terreno tiene una superficie catastral registrada de ' + area + '.');
    else pending.push(horizontal ? 'Consultar la superficie atribuida a la unidad en propiedad horizontal.' : 'Confirmar la superficie del terreno en el catastro.');
    if (horizontal) municipal.push(['Superficie del lote matriz', metric(properties.area_terre, 'm²')]);
    municipal.push(['Área de construcción registrada', metric(properties.area_const, 'm²')]);
    if (horizontal) pending.push('Revisar los derechos de la unidad y las autorizaciones para intervenir en el lote matriz.');
  } else if (!drawing?.is_example) pending.push('Vincular el plano con su predio en Quito para contrastarlo con el catastro.');

  // The browser-side IRM for the property sheet and the file submitted with
  // the drawing are independent documents; identify each source explicitly.
  if (parcelIrm || parcelIrmName) {
    municipal.push(['IRM de la ficha predial', [parcelIrmName, parcelIrmError || (parcelIrm ? (parcelIrmReviewed ? 'Extracción automática · Revisión del IRM declarada por el usuario' : 'Extracción pendiente de revisión') : 'Lectura pendiente')].filter(Boolean).join(' · ')]);
    if (parcelIrm) {
      municipal.push(...extractedIrmRows(parcelIrm));
      if (!parcelIrmReviewed) pending.push('Contrastar los parámetros extraídos con el IRM de la ficha predial.');
    } else pending.push('Revisar el PDF del IRM antes de utilizar sus parámetros.');
  }
  if (parcelIrm && input.parcelConclusion) findings.push('Evaluación predial del escenario seleccionado. ' + input.parcelConclusion + '.');
  if (parcelIrm && input.parcelCapacity) {
    const capacity = input.parcelCapacity;
    municipal.push(['Área de referencia para el cálculo del COS', metric(capacity.referenceArea, 'm²')],
      ['Ocupación teórica máxima en planta baja según COS', metric(capacity.groundArea, 'm²')],
      ['Área total computable teórica según COS', metric(capacity.totalArea, 'm²')]);
    findings.push('Con los parámetros revisados por el usuario, el COS da una ocupación teórica máxima de ' + metric(capacity.groundArea, 'm²') + ' en planta baja. Los retiros y otras condiciones pueden reducir la superficie disponible.');
  } else if (parcelIrm && input.parcelAreaNeedsReview) {
    pending.push('Aclarar el régimen, la zonificación y las condiciones que afectan al lote antes de atribuir una capacidad edificable.');
  }
  if (drawingIrm) {
    const identity = planningIdentity(drawing, drawingIrm, properties);
    municipal.push(['IRM aportado con el plano', (drawingIrm.filename || 'Documento adjunto') + ' · Valores extraídos del archivo'],
      ...extractedIrmRows(drawingIrm));
    if (identity.mismatch) pending.push('Resolver la discrepancia entre los números de predio del plano, el IRM y la ficha.');
    else if (!checks.some(item => item.id === 'identity' && item.status === 'within_reviewed_limits'))
      pending.push('Confirmar que el plano y el IRM adjunto corresponden al mismo predio.');
  } else if (!drawing?.is_example && (drawing || !parcelIrm)) {
    pending.push(drawing ? 'Adjuntar el IRM del predio al estudio del plano para contrastar la propuesta con sus parámetros.'
      : 'Aportar el IRM del predio para revisar la ocupación, los retiros y las demás condiciones aplicables.');
  }

  if (drawing) {
    const source = drawing.package?.selected_entry || drawing.filename || 'Plano aportado';
    measurements.push(['Plano de referencia', source], ['Escala', planning?.snapshot?.scale?.metresPerUnit > 0 ? 'Confirmada por el usuario' : 'Pendiente de confirmar']);
    if (drawing.inspection_error) pending.push('Revisar el dibujo. ' + drawing.inspection_error);
    else if (drawing.drawing_views?.some(view => hasPartialExtraction(view.extraction))) pending.push('El dibujo se extrajo parcialmente. Contrastar los elementos omitidos con el archivo original.');
    const selectedArea = usableFootprint(planning?.snapshot) ? polygonArea(planning.snapshot.footprint) : null;
    if (selectedArea !== null) {
      measurements.push(['Huella existente seleccionada', metric(selectedArea, 'm²')]);
      if (planning.snapshot.source?.approximate) pending.push('Contrastar el contorno aproximado de la huella con la geometría original.');
      findings.push('El contorno elegido como huella existente mide ' + metric(selectedArea, 'm²') + ' con la escala indicada en el plano.');
      if (!result) pending.push('Obtener una evaluación actual de la implantación antes de interpretar la ampliación o los retiros.');
    } else pending.push('Confirmar la escala y seleccionar el contorno que representa la planta baja completa.');
    if (result?.metrics) {
      const m = result.metrics;
      measurements.push(['Superficie añadida por la ampliación', metric(m.extension_added_m2, 'm²')],
        ['Huella de la propuesta', metric(m.combined_footprint_m2, 'm²')], ['Ocupación geométrica del predio', metric(m.geometric_coverage_percent, '%')]);
      if (m.extension_added_m2 > 0 && Number.isFinite(m.combined_footprint_m2)) findings.push('La ampliación añade ' + metric(m.extension_added_m2, 'm²') + ' a la huella. La propuesta ocuparía ' + metric(m.combined_footprint_m2, 'm²') + ' en planta baja.');
    }
    for (const item of selections || []) {
      const unit = item.kind === 'floor_area' ? 'm²' : 'm';
      const description = item.kind === 'floor_area' ? 'Superficie' : 'Altura';
      const perimeter = item.kind === 'floor_area' ? metric(item.perimeter, 'm') : null;
      measurements.push([item.room + ' · ' + description, [metric(item.value, unit), perimeter && 'Perímetro ' + perimeter, item.source, item.view, item.approximate && 'Geometría aproximada'].filter(Boolean).join(' · ')]);
    }
  } else pending.push('Para estudiar una ampliación, aportar un plano a escala y seleccionar la huella existente.');
  const conflicts = checks.filter(check => check.status === 'conflict');
  if (conflicts.length) findings.push('La revisión preliminar señala conflictos en ' + conflicts.map(check => check.title).join(', ') + '. Consulta el detalle antes de continuar.');
  if (!findings.length) findings.push(drawing ? 'El informe identifica el plano aportado. La evidencia disponible todavía es insuficiente para determinar la ocupación del terreno.' : 'El informe identifica la ficha consultada. Falta evidencia para evaluar una posible ampliación.');
  return {date, subject, findings, pending, municipal, measurements, checks};
}

function Evidence({title, rows}) {
  const present = rows.filter(([,value]) => value != null && value !== '');
  if (!present.length) return null;
  return <section><h2>{title}</h2><dl className="predio-report-evidence">{present.map(([label, value], i) =>
    <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>;
}

export default function ParcelFindingsReport(input) {
  const [report, setReport] = useState(null);
  const [draft, setDraft] = useState(null);
  const trigger = useRef(null), heading = useRef(null);
  const note = draft && draft.drawing === input.drawing && draft.parcel === input.properties ? draft.text : '';
  function close() {
    setReport(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  useEffect(() => {
    if (!report) return;
    heading.current?.focus();
    const previousTitle = document.title;
    document.title = 'PredioAI · Informe de hallazgos · ' + report.subject;
    const onKey = event => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => { if (document.title.startsWith('PredioAI · Informe de hallazgos')) document.title = previousTitle; window.removeEventListener('keydown', onKey); };
  }, [report]);
  return <>
    <button type="button" className="secondary predio-report-trigger" ref={trigger} onClick={() => setReport(prepareReport(input))}>Crear informe de hallazgos</button>
    {report && createPortal(<section className="predio-report-preview" aria-label="Vista previa del informe">
      <div className="predio-report-actions"><button type="button" className="secondary" onClick={close}>Volver al estudio</button>
        <button type="button" className="primary-action" onClick={() => window.print()}>Imprimir / Guardar PDF</button></div>
      <article className="predio-findings-report">
        <header><p>PredioAI · Distrito Metropolitano de Quito</p><h1 tabIndex={-1} ref={heading}>Informe de hallazgos</h1>
          <p><strong>{report.subject}</strong> · {report.date}</p></header>
        <section><h2>Hallazgos</h2><ul>{report.findings.map(item => <li key={item}>{item}</li>)}</ul></section>
        <Evidence title="Evidencia municipal" rows={report.municipal}/>
        <Evidence title="Plano y mediciones" rows={report.measurements}/>
        {report.checks.length > 0 && <section><h2>Revisión de la propuesta</h2><dl className="predio-report-checks">{report.checks.map(check => <div key={check.id}>
          <dt>{check.title} · {checkStatus[check.status] || 'Por revisar'}</dt><dd>{check.message}
            {Number.isFinite(check.actual) && Number.isFinite(check.limit) && ' Valor evaluado ' + metric(check.actual, check.unit) + ' · Límite revisado ' + metric(check.limit, check.unit) + '.'}</dd>
        </div>)}</dl></section>}
        {report.pending.length > 0 && <section><h2>Pendientes de revisión</h2><ul>{report.pending.map(item => <li key={item}>{item}</li>)}</ul></section>}
        <section className="predio-report-observations"><h2><label htmlFor="predio-report-note">Observaciones del usuario</label></h2>
          <textarea id="predio-report-note" rows="4" maxLength="5000" value={note} placeholder="Añade tus observaciones o próximos pasos para el propietario."
            onChange={event => setDraft({drawing: input.drawing, parcel: input.properties, text: event.target.value})}/>
          <p className="predio-report-print-note">{note.trim() || 'Sin observaciones añadidas.'}</p></section>
        <footer>Estudio preliminar basado en las fuentes indicadas. La aprobación de obra corresponde al Municipio de Quito.</footer>
      </article>
    </section>, document.body)}
  </>;
}
