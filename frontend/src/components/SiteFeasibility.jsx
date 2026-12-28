import React,{useEffect,useRef,useState} from 'react';
import {documentValidationError} from '../documentWorkflow.js';
import './SiteFeasibility.css';

const projects=[['apartments','Conjunto de departamentos'],['housing','Vivienda residencial'],['subdivision','Urbanización / subdivisión'],['commercial','Proyecto comercial']];
const sections=[
  ['Terreno y geología',['slope','geology','geology_detail','deposits','faults']],
  ['Amenazas naturales',['landslide','flood','subsidence','volcanic','ashfall']],
  ['Accesos, agua e infraestructura',['road_main','road_local','road_projected','road_approved','water','ravine','moisture']]
];
const labels={available:'Consultado',no_features:'Sin entidades devueltas',unavailable:'No disponible',required:'Requisito / paso previo',review:'Revisión técnica',potential:'Potencial conceptual'};
const fmt=(v,unit='')=> typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('es-EC',{maximumFractionDigits:2})+unit:(v||'No detectado');
const imgSrc=data=>'data:image/png;base64,'+data;

function downloadReport(result){
  const bytes=Uint8Array.from(atob(result.pdf),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download='PredioAI_Informe_Territorial_'+result.irm.predio+'.pdf';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function Metric({name,value}){return <div><dt>{name}</dt><dd>{value}</dd></div>}
function LayerCard({layer}){
  const [show,setShow]=useState(false);
  const m=layer.metrics||{};
  return <article className="sf-layer">
    <div className="sf-layer-title"><h3>{layer.title}</h3><span className={'sf-status '+layer.status}>{labels[layer.status]||layer.status}</span></div>
    {layer.image&&<button type="button" className="sf-map-button" onClick={()=>setShow(!show)} aria-expanded={show} aria-label={(show?'Reducir':'Ampliar')+' mapa de '+layer.title}><img loading="lazy" src={imgSrc(layer.image)} alt={'Mapa de '+layer.title+' con leyenda, ubicación y escala'}/></button>}
    {show&&layer.image&&<div className="sf-lightbox" role="dialog" aria-modal="false" aria-label={'Mapa de '+layer.title}><button type="button" onClick={()=>setShow(false)}>Cerrar mapa ×</button><img src={imgSrc(layer.image)} alt={'Mapa ampliado de '+layer.title}/></div>}
    <p className="sf-layer-summary">{layer.summary}</p>
    {m.classes&&<div className="sf-bars" aria-label="Distribución de pendientes por celdas"><div className="sf-bar-track">{m.classes.map((c,i)=><i key={c.label} style={{width:c.percent+'%',background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>)}</div><div className="sf-bar-labels">{m.classes.map((c,i)=><span key={c.label}><i style={{background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>{c.label} · {c.percent}%</span>)}</div></div>}
    {Array.isArray(m.hits)&&m.hits.length>0&&<details><summary>Ver intersecciones y atributos ({m.hits.length})</summary><ul>{m.hits.map((h,i)=><li key={i}><strong>{h.class}</strong>{h.area_percent!=null?' · '+h.area_percent+'% de superficie por clase':' · punto de referencia'}{Object.entries(h.attributes||{}).map(([k,v])=><div key={k}>{k}: {v}</div>)}</li>)}</ul></details>}
    <p className="sf-source-note">{layer.detail}</p>
    <a href={layer.source} target="_blank" rel="noopener noreferrer">Consultar fuente ↗</a>
  </article>
}
export default function SiteFeasibility({api,initialFile}){
  const [file,setFile]=useState(initialFile||null);
  const [project,setProject]=useState('apartments');
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const req=useRef(null), seq=useRef(0);
  useEffect(()=>()=>{seq.current++;req.current?.abort()},[]);
  useEffect(()=>{if(!busy)return;const t=setInterval(()=>setElapsed(v=>v+1),1000);return()=>clearInterval(t)},[busy]);
  function reset(){seq.current++;req.current?.abort();setBusy(false);setResult(null);setError('')}
  async function run(example=false){
    const issue=example?'':documentValidationError(file,'irm');
    if(issue||(!example&&!file)){setError(issue||'Selecciona un IRM PDF.');return}
    const controller=new AbortController();req.current?.abort();req.current=controller;
    const id=++seq.current;
    setBusy(true);setElapsed(0);setError('');setResult(null);
    const timeout=setTimeout(()=>controller.abort(),150000);
    try{
      let response;
      if(example){response=await fetch(api+'/api/site-feasibility/example?project='+encodeURIComponent(project),{signal:controller.signal})}
      else{const body=new FormData();body.append('file',file);body.append('project',project);response=await fetch(api+'/api/site-feasibility',{method:'POST',body,signal:controller.signal})}
      const data=await response.json();
      if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:'No se pudo completar la consulta.');
      if(!data.irm||!Array.isArray(data.layers)||!data.pdf)throw new Error('La respuesta del servicio no es válida.');
      if(id===seq.current)setResult(data);
    }catch(e){if(id===seq.current)setError(controller.signal.aborted?'La consulta tardó más de lo previsto. Vuelve a intentarlo.':e.message||'No se pudo conectar con el servicio territorial.')}
    finally{clearTimeout(timeout);if(id===seq.current)setBusy(false)}
  }
  const count=result?.layers.filter(l=>l.status==='available').length||0;
  return <section className="sf-workspace">
    <header className="sf-hero">
      <div><p className="sf-kicker">PREDIOAI · DESARROLLO INMOBILIARIO</p><h1>Análisis territorial</h1><p>Evalúa el terreno antes de diseñar. Cruza el IRM con cartografía de relieve, geología, amenazas y accesos para orientar un anteproyecto.</p></div>
      <span className="sf-hero-tag">Quito · Prefactibilidad</span>
    </header>
    <div className="sf-intake">
      <div><h2>Iniciar estudio</h2><p>Utiliza un IRM con texto seleccionable. No necesitas adjuntar planos arquitectónicos.</p>
        <label htmlFor="sf-project">Tipo de proyecto</label><select id="sf-project" value={project} disabled={busy} onChange={e=>{setProject(e.target.value);reset()}}>{projects.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
      </div>
      <div><label htmlFor="sf-irm">Informe de Regulación Metropolitana (PDF)</label><input id="sf-irm" type="file" accept=".pdf,application/pdf" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);reset()}}/>
      {file&&<p className="sf-file">{file.name}</p>}
      <div className="sf-actions"><button type="button" className="sf-primary" disabled={busy||!file} onClick={()=>run(false)}>Analizar IRM</button><button type="button" className="sf-secondary" disabled={busy} onClick={()=>run(true)}>Probar predio 247315</button></div>
      <p className="sf-privacy">El IRM se procesa en memoria. El ejemplo contiene solo variables prediales, sin datos del titular.</p></div>
    </div>
    {busy&&<div className="sf-working" role="status"><span className="sf-spinner"/><div><strong>Consultando catastro y fuentes territoriales…</strong><p>{elapsed>20?'Algunas fuentes pueden tardar; devolveremos las capas disponibles y señalaremos las que no respondan.':'Localizando el predio, calculando pendiente y preparando cartografía.'} ({elapsed} s)</p></div><button type="button" className="sf-secondary" onClick={reset}>Cancelar</button></div>}
    {error&&<div className="sf-error" role="alert">{error}</div>}
    {!result&&!busy&&<div className="sf-empty"><h2>De la información municipal al estudio del sitio</h2><div className="sf-empty-grid"><div><strong>01 · Localización</strong><p>Identifica el predio y su límite catastral.</p></div><div><strong>02 · Evidencia territorial</strong><p>Visualiza mapas y cruces de fuentes geográficas.</p></div><div><strong>03 · Informe</strong><p>Descarga hallazgos y recomendaciones de revisión en PDF.</p></div></div></div>}
    {result&&<>
      <div className="sf-result-head">
        <div><p className="sf-kicker">ESTUDIO · {result.irm.date||'Fecha IRM no detectada'}</p><h2>Predio {result.irm.predio}</h2><p>{[result.irm.sector,result.irm.parish].filter(Boolean).join(' · ')} — {result.project}</p></div>
        <button type="button" className="sf-primary" onClick={()=>downloadReport(result)}>↓ Descargar informe PDF</button>
      </div>
      <div className="sf-alert"><strong>Prefactibilidad condicionada</strong><p>{result.conclusion} {count} de {result.layers.length} capas con evidencia cartográfica devuelta; consulta {result.generated_at.slice(0,10)}.</p></div>
      <div className="sf-overview">
        <div className="sf-panel"><h3>Localización</h3>{result.map?<img className="sf-location-map" src={imgSrc(result.map)} alt="Mapa del predio, punto referencial, escala y norte"/>:<p>Localización no disponible.</p>}<p>{result.parcel.note}</p>{result.reference&&<p className="sf-coordinate">{result.reference.latitude.toFixed(7)}, {result.reference.longitude.toFixed(7)} · WGS84</p>}<a href={result.parcel.source} target="_blank" rel="noopener noreferrer">Fuente catastral ↗</a></div>
        <div className="sf-panel"><h3>Información del IRM</h3><dl className="sf-metrics">
          <Metric name="Área escritura" value={fmt(result.irm.area,' m²')}/><Metric name="Área catastral calculada" value={fmt(result.parcel.area_m2,' m²')}/>
          <Metric name="COS PB" value={fmt(result.irm.cos_pb,'%')}/><Metric name="COS total" value={fmt(result.irm.cos_total,'%')}/>
          <Metric name="Pisos" value={fmt(result.irm.floors)}/><Metric name="Altura" value={fmt(result.irm.height,' m')}/>
          <Metric name="Ocupación teórica PB" value={fmt(result.capacity.footprint_m2,' m²')}/><Metric name="Área computable teórica" value={fmt(result.capacity.total_m2,' m²')}/>
        </dl><p><strong>Uso declarado:</strong> {fmt(result.irm.land_use)}</p><p className="sf-source-note">Capacidad matemática sobre área de escritura, antes de afectaciones. No representa edificabilidad autorizada.</p>{result.irm.flags.length>0&&<ul className="sf-flags">{result.irm.flags.map(f=><li key={f}>{f}</li>)}</ul>}</div>
      </div>
      <section className="sf-recommendations"><h2>Recomendaciones para el proyecto</h2><div className="sf-rec-grid">{result.recommendations.map((r,i)=><article key={i}><span className={'sf-status '+r.level}>{labels[r.level]}</span><h3>{r.title}</h3><p>{r.text}</p></article>)}</div></section>
      {sections.map(([heading,keys])=><section className="sf-layer-section" key={heading}><h2>{heading}</h2><div className="sf-layer-grid">{keys.map(k=>result.layers.find(l=>l.key===k)).filter(Boolean).map(l=><LayerCard key={result.irm.predio+'-'+l.key} layer={l}/>)}</div></section>)}
      <div className="sf-report-footer"><div><h2>Informe de prefactibilidad</h2><p>Incluye mapas, variables del IRM, resultados disponibles, fuentes, limitaciones y próximos pasos de revisión.</p></div><button type="button" className="sf-primary" onClick={()=>downloadReport(result)}>↓ Descargar informe PDF</button></div>
    </>}
  </section>
}
