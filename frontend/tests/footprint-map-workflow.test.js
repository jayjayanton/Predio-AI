import test, {after, afterEach, before, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import React, {act} from 'react';
import {JSDOM} from 'jsdom';
import {build} from 'vite';

const frontendRoot = fileURLToPath(new URL('..', import.meta.url));
const previousGlobals = new Map();
const parcel = {type: 'FeatureCollection', features: [{type: 'Feature', properties: {n_predio: '123456', tipo_propi: 'UNIPROPIEDAD', area_terre: 900},
  geometry: {type: 'Polygon', coordinates: [[[-78.50015, -.20015], [-78.49985, -.20015], [-78.49985, -.19985], [-78.50015, -.19985], [-78.50015, -.20015]]]}}]};
const blueprint = {filename: 'workflow-test.dxf', format: 'dxf', units_code: 4, drawing_views: [{name: 'Planta baja de prueba', page: 1,
  extraction: {scope: 'modelspace', status: 'supported_geometry', rendered_primitives: 1, omitted_entity_counts: {}},
  elements: [{id: 'test-footprint', kind: 'polyline', source_type: 'LWPOLYLINE', layer: 'Huella de prueba', closed: true,
    points: [[0, 0], [10000, 0], [10000, 6000], [0, 6000], [0, 0]]}]}]};
const irm = {filename: 'irm-test.pdf', pages: [], candidate_irm_fields: {predio: {raw: '123456'}}, planning_evidence: {property_regime: 'individual', flags: []}};
let dom, tempDirectory, App, createRoot, root, container, mapModuleUrl, inspection, requests, scrolls, parcelReply, assessmentChecks;

before(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {url: 'https://predio.test/#planos'});
  const globals = {window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement,
    localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage, File: dom.window.File, FormData: dom.window.FormData,
    requestAnimationFrame: callback => setTimeout(callback, 0), cancelAnimationFrame: clearTimeout,
    ResizeObserver: class {observe() {} disconnect() {}}, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url, options = {}) => {
      requests.push({url: String(url), ...options});
      const value = String(url).includes('/api/predios/') ? parcelReply : String(url).includes('/api/documents/analyze') ? inspection
        : String(url).includes('/api/planning/assess') ? {status: 'preliminary', metrics: {existing_footprint_m2: 60, extension_added_m2: 0, combined_footprint_m2: 60},
          checks: await assessmentChecks, placed: {type: 'FeatureCollection', features: []}, warnings: []} : {};
      return {ok: true, json: async () => structuredClone(value)};
    }};
  for (const [name, value] of Object.entries(globals)) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, {value, configurable: true, writable: true});
  }
  window.matchMedia = () => ({matches: true, addEventListener() {}, removeEventListener() {}});
  window.scrollTo = () => {};
  HTMLElement.prototype.scrollIntoView = function () {scrolls.push(this.id || this.className);};
  HTMLElement.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 800, height: 560, right: 800, bottom: 560});
  HTMLElement.prototype.setPointerCapture = () => {};
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  ({createRoot} = await import('react-dom/client'));
  // Exercise the actual App, viewer and planner. Only Leaflet is replaced;
  // tile rendering and browser layout are outside this state/focus regression.
  const output = await build({configFile: false, root: frontendRoot, logLevel: 'silent', plugins: [{name: 'workflow-map-boundaries', enforce: 'pre',
    resolveId(source) {if (source.endsWith('/irmBrowser.js')) return '\0workflow-irm-parser';
      if (source.endsWith('/FootprintMap.jsx') || source.endsWith('/ParcelMap.jsx')) return source.endsWith('/FootprintMap.jsx') ? '\0workflow-footprint-map' : '\0workflow-parcel-map';},
    load(id) {if (id === '\0workflow-irm-parser') return 'export async function inspectIrmInBrowser(file) { return file.fixture; }';
      if (id.startsWith('\0workflow-')) return `import React from 'react';export default function Map(){return React.createElement('div',{'data-testid':'${id.slice(1)}'},'Mapa de prueba');}`;}}],
    build: {ssr: join(frontendRoot, 'src/App.jsx'), write: false, target: 'node20', minify: false}});
  const cache = join(frontendRoot, 'node_modules/.cache/predio-component-tests');
  await mkdir(cache, {recursive: true}); tempDirectory = await mkdtemp(join(cache, 'footprint-workflow-'));
  for (const item of output.output) if (item.type === 'chunk') {
    const path = join(tempDirectory, item.fileName); await mkdir(dirname(path), {recursive: true}); await writeFile(path, item.code);
  }
  const entry = output.output.find(item => item.type === 'chunk' && item.isEntry);
  const mapChunk = output.output.find(item => item.type === 'chunk' && Object.hasOwn(item.modules, '\0workflow-footprint-map'));
  assert.ok(mapChunk, 'the lazy map fixture is emitted');
  mapModuleUrl = pathToFileURL(join(tempDirectory, mapChunk.fileName)).href;
  ({default: App} = await import(pathToFileURL(join(tempDirectory, entry.fileName)).href));
});
beforeEach(async () => {
  requests = []; scrolls = []; parcelReply = structuredClone(parcel); assessmentChecks = [];
  inspection = {blueprint, irm, predio_number: '123456', activities: [{label: 'Ampliar habitación'}]};
  window.location.hash = 'planos';
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(React.createElement(App))); await flush();
});
afterEach(async () => {await act(async () => root.unmount()); container.remove();});
after(async () => {
  dom?.window.close();
  for (const [name, descriptor] of previousGlobals) {if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];}
  if (tempDirectory) await rm(tempDirectory, {recursive: true, force: true});
});

const flush = async (milliseconds = 20) => act(async () => new Promise(resolve => setTimeout(resolve, milliseconds)));
const visible = element => !element.closest('[hidden]');
function button(label) {
  const found = [...container.querySelectorAll('button')].find(element => visible(element) && (element.getAttribute('aria-label') || element.textContent).trim() === label);
  assert.ok(found, `button ${label}`); return found;
}
async function click(label) {await act(async () => button(label).click()); await flush();}
async function value(id, text) {
  const element = document.getElementById(id); assert.ok(element, `field ${id}`);
  const prototype = element.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, text);
    element.dispatchEvent(new dom.window.Event(element.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));
  }); await flush();
}
async function prepareFootprint() {
  await click('Vincular predio (opcional)'); await value('identifierType', 'n_predio'); await value('predio', '123456');
  await click('Buscar predio'); await click('Iniciar proyecto →'); await value('work-type', 'expansion');
  const fileInput = document.getElementById('blueprint-upload');
  Object.defineProperty(fileInput, 'files', {value: [new File(['0\nEOF\n'], 'workflow-test.dxf', {type: 'application/dxf'})], configurable: true});
  await act(async () => fileInput.dispatchEvent(new dom.window.Event('change', {bubbles: true}))); await flush();
  await click('Inspeccionar mi plano'); await click('Aplicar unidad'); await click('Capas');
  await click('Seleccionar todo visible (1)'); await click('Huella');
  await act(async () => container.querySelector('.cad-footprint-confirm input').click()); await flush();
  await click('Usar como huella');
  await act(async () => {await import(mapModuleUrl);}); await flush();
}

test('selecting a footprint reveals and focuses its parcel map without replaying on a report return', async () => {
  await prepareFootprint();
  assert.ok(container.querySelector('[data-testid="workflow-footprint-map"]'));
  assert.equal(document.activeElement.id, 'footprint-planner');
  assert.ok(scrolls.includes('footprint-planner'));
  assert.match(container.querySelector('.footprint-tabs .is-active').textContent, /Ubicar en el predio/);
  const before = scrolls.filter(id => id === 'footprint-planner').length;
  await click('03Revisar con el IRM'); await click('Ver resumen documental →'); await click('1 · Planos y actividades');
  assert.match(container.querySelector('.footprint-tabs .is-active').textContent, /Revisar con el IRM/);
  assert.equal(scrolls.filter(id => id === 'footprint-planner').length, before);
  assert.ok(requests.some(request => request.url.includes('/api/documents/analyze')));
});

test('a customer can take the selected parcel from municipal evaluation into the drawing study', async () => {
  await click('Mi predio');
  await value('identifierType', 'n_predio');
  await value('predio', '123456');
  await click('Buscar predio');
  await click('Consultar IRM y evaluar →');
  await click('Estudiar una ampliación en este predio →');

  assert.equal(window.location.hash, '#planos');
  assert.equal(container.querySelector('#work-type').value, 'expansion');
  assert.equal(container.querySelector('[aria-label="Número de predio para consulta IRM"]').value, '123456');
  const input = container.querySelector('#blueprint-upload');
  const drawing = new File(['DXF fixture'], 'Planta-baja.dxf');
  Object.defineProperty(input, 'files', {value: [drawing], configurable: true});
  await act(async () => input.dispatchEvent(new dom.window.Event('change', {bubbles: true})));
  await click('Inspeccionar mi plano');
  const request = requests.find(item => item.url.includes('/api/documents/analyze'));
  assert.equal(request.body.get('predio_number'), '123456');
  assert.equal(request.body.get('blueprint'), drawing);
});

test('the missing-IRM action reveals the actual upload controls and focuses the IRM file field', async () => {
  inspection = {...inspection, irm: null}; await prepareFootprint();
  assert.equal(document.getElementById('project-intake-content').hidden, true);
  await click('Añadir IRM');
  assert.equal(document.getElementById('project-intake-content').hidden, false);
  assert.equal(document.activeElement.id, 'irm-upload');
});

async function openFindings() {
  await click('Crear informe de hallazgos');
  const dialog = document.querySelector('section[aria-label="Vista previa del informe"]');
  assert.ok(dialog, 'the findings preview opens');
  assert.match(dialog.textContent, /Informe de hallazgos/i);
  return dialog;
}

async function useReportAction(dialog, label) {
  const action = Array.from(dialog.querySelectorAll('button')).find(element => label.test(element.textContent));
  assert.ok(action, 'report action ' + label);
  await act(async () => action.click());
}

test('a parcel-only report prints selected evidence and the user’s observations without carrying them to another parcel', async t => {
  Object.assign(parcelReply.features[0].properties, {
    parroquia: 'NAYÓN', propietario: 'PRIVADO-NOMBRE-DE-PRUEBA', cedula: 'PRIVADO-ID-DE-PRUEBA',
  });
  await click('Mi predio');
  await value('identifierType', 'n_predio');
  await value('predio', '123456');
  await click('Buscar predio');
  let dialog = await openFindings();
  const report = dialog.querySelector('article');
  assert.ok(report, 'only the report is intended for printing');
  assert.match(report.textContent, /123456/);
  assert.match(report.textContent, /NAYÓN/i);
  assert.match(report.textContent, /900\s*m²/);
  assert.match(report.textContent, /IRM/);
  assert.match(report.textContent, /pendiente|sin adjuntar|sin IRM|no (?:se )?(?:ha |adjunt|aport|dispon)/i);
  assert.doesNotMatch(report.textContent, /PRIVADO-/);

  const observations = 'Revisar el lindero norte con <la arquitecta>.';
  const field = dialog.querySelector('textarea');
  assert.ok(field, 'users can add their own observations before printing');
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(field, observations);
    field.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
  });
  const print = t.mock.method(window, 'print', () => {
    assert.ok(report.textContent.includes(observations), 'the printed page includes the literal note');
  });
  await useReportAction(dialog, /imprimir|guardar PDF/i);
  assert.equal(print.mock.callCount(), 1);
  await useReportAction(dialog, /volver al estudio|cerrar/i);
  dialog = await openFindings();
  assert.equal(dialog.querySelector('textarea').value, observations);
  await useReportAction(dialog, /volver al estudio|cerrar/i);

  Object.assign(parcelReply.features[0].properties, {n_predio: '654321', parroquia: 'PIFO', area_terre: 425});
  await value('predio', '654321');
  await click('Buscar predio');
  dialog = await openFindings();
  const nextReport = dialog.querySelector('article').textContent;
  assert.match(nextReport, /654321/);
  assert.match(nextReport, /425\s*m²/);
  assert.doesNotMatch(nextReport, /123456|NAYÓN|900\s*m²|lindero norte/i);
  assert.equal(dialog.querySelector('textarea').value, '');
});

test('a calibrated footprint report includes the current check and drops it when placement changes', async () => {
  const originalMessage = 'Revisar el origen sobre el lindero norte.';
  assessmentChecks = [{id: 'placement', title: 'Implantación en el predio', status: 'pending', message: originalMessage}];
  await prepareFootprint();
  await flush(360);
  const dialog = await openFindings();
  const report = dialog.querySelector('article').textContent;
  assert.match(report, /workflow-test\.dxf/i);
  assert.match(report, /900\s*m²/);
  assert.match(report, /60\s*m²/);
  assert.match(report, /escala/i);
  assert.match(report, /preliminar/i);
  assert.ok(report.includes(originalMessage));
  await useReportAction(dialog, /volver al estudio|cerrar/i);
  let finishAssessment;
  assessmentChecks = new Promise(resolve => { finishAssessment = resolve; });
  try {
    await act(async () => container.querySelector('.footprint-placement-confirm input').click());
    const revised = await openFindings();
    const changedReport = revised.querySelector('article').textContent;
    assert.ok(!changedReport.includes(originalMessage), 'the old assessment cannot be printed while a new one is pending');
    assert.match(changedReport, /60\s*m²/, 'the recorded local geometry remains available');
  } finally {
    await act(async () => finishAssessment([]));
  }
});

test('opening the demo after selecting a property produces a fictional, unlinked report', async () => {
  await click('Mi predio');
  await value('identifierType', 'n_predio');
  await value('predio', '123456');
  await click('Buscar predio');
  await click('Estudiar una huella o ampliación →');
  await click('Ver plano de ejemplo');
  const dialog = await openFindings();
  const report = dialog.querySelector('article').textContent;
  assert.match(report, /fictici[oa]/i);
  assert.doesNotMatch(report, /123456|900\s*m²/);
});

for (const horizontal of [false, true]) {
  test(horizontal ? 'a reviewed IRM does not attribute the parent lot’s capacity to a horizontal unit'
    : 'a property-only report includes the theoretical COS capacity only after review', async () => {
    if (horizontal) Object.assign(parcelReply.features[0].properties, {tipo_propi: 'PROPIEDAD HORIZONTAL', area_ter_1: 175});
    await click('Mi predio');
    await value('identifierType', 'n_predio');
    await value('predio', '123456');
    await click('Buscar predio');
    await click('Consultar IRM y evaluar →');
    const file = new File(['PDF fixture'], 'irm-test.pdf', {type: 'application/pdf'});
    file.fixture = {filename: file.name, candidate_irm_fields: {
      predio: {raw: '123456'}, area_terreno: {raw: '900'}, cos_pb: {raw: '40'}, cos_total: {raw: '80'}, pisos: {raw: '2'},
    }};
    const upload = container.querySelector('#developer-irm-upload');
    Object.defineProperty(upload, 'files', {value: [file], configurable: true});
    await act(async () => upload.dispatchEvent(new dom.window.Event('change', {bubbles: true})));
    await flush();
    const beforeReview = await openFindings();
    assert.doesNotMatch(beforeReview.querySelector('article').textContent, /360\s*m²|720\s*m²/);
    await useReportAction(beforeReview, /volver al estudio|cerrar/i);
    await act(async () => container.querySelector('.irm-confirm input').click());
    const reviewed = (await openFindings()).querySelector('article').textContent;
    if (horizontal) {
      assert.match(reviewed, /175\s*m²/);
      assert.match(reviewed, /lote matriz/i);
      assert.doesNotMatch(reviewed, /Ocupación teórica máxima en planta baja según COS|Área total computable teórica según COS/i);
    } else {
      assert.match(reviewed, /Ocupación teórica máxima en planta baja según COS360\s*m²/i);
      assert.match(reviewed, /Área total computable teórica según COS720\s*m²/i);
    }
  });
}
