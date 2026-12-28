import React,{useEffect,useRef,useState} from 'react';
import {territorialFileError,territorialForm,completedResults,layerMetric} from '../territorialWorkflow.js';
import './SiteFeasibility.css';

const projects=[['apartments','Conjunto de departamentos'],['housing','Vivienda residencial'],['subdivision','Urbanización / subdivisión'],['commercial','Proyecto comercial']];
const sections=[
  ['Entorno catastral e imagen del sitio',['cadastre_context','orthophoto','imagery']],
  ['Desarrollo inmobiliario cercano · Atlas Quito',['atlas_precedents']],
  ['Relieve regional y comparación de modelos',['elevation','slope']],
  ['Subsuelo y niveles bajo rasante',['subgrade','subsurface']],
  ['Geología cartografiada',['geology','geology_detail','deposits','faults']],
  ['Amenazas naturales',['landslide','flood','subsidence','volcanic','ashfall']],
  ['Accesos, agua e infraestructura',['road_main','road_local','road_projected','road_approved','water','ravine','moisture']]
];
const labels={available:'Consultado',no_features:'Sin entidades devueltas',unavailable:'No disponible',required:'Requisito / paso previo',review:'Revisión técnica',potential:'Potencial conceptual'};
const fmt=(v,unit='')=> typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('es-EC',{maximumFractionDigits:2})+unit:(v||'No detectado');
const imgSrc=data=>'data:image/png;base64,'+data;

function downloadPdf(pdf,filename){
  const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function downloadReport(result){downloadPdf(result.pdf,'PredioAI_Informe_Territorial_'+result.irm.predio+'.pdf')};

function Metric({name,value}){return <div><dt>{name}</dt><dd>{value}</dd></div>}
function LayerCard({layer}){
  const [show,setShow]=useState(false);
  const [clipped,setClipped]=useState(false);
  const display=clipped&&layer.parcel_image?layer.parcel_image:layer.image;
  const m=layer.metrics||{};
  return <article className={'sf-layer'+(layer.key==='atlas_precedents'?' sf-atlas-wide':'')}>
    <div className="sf-layer-title"><h3>{layer.title}</h3><span className={'sf-status '+layer.status}>{labels[layer.status]||layer.status}</span></div>
    {layer.parcel_image&&<div className="sf-view-switch" role="group" aria-label="Extensión del mapa"><button type="button" aria-pressed={!clipped} onClick={()=>setClipped(false)}>Entorno</button><button type="button" aria-pressed={clipped} onClick={()=>setClipped(true)}>Solo predio</button></div>}
    {display&&<button type="button" className="sf-map-button" onClick={()=>setShow(!show)} aria-expanded={show} aria-label={(show?'Reducir':'Ampliar')+' mapa de '+layer.title}><img loading="lazy" src={imgSrc(display)} alt={'Mapa de '+layer.title+' con leyenda, ubicación y escala'}/></button>}
    {show&&display&&<div className="sf-lightbox" role="dialog" aria-modal="false" aria-label={'Mapa de '+layer.title}><button type="button" onClick={()=>setShow(false)}>Cerrar mapa ×</button><img src={imgSrc(display)} alt={'Mapa ampliado de '+layer.title}/></div>}
    <p className="sf-layer-summary">{layer.summary}</p>
    {layer.key==='atlas_precedents'&&m.rings&&<div className="sf-atlas-context">
      <div className="sf-atlas-rings">{m.rings.map(r=><div key={r.radius_m}><strong>{r.radius_m<1000?r.radius_m+' m':r.radius_m/1000+' km'}</strong><span>{r.records==null?'Registros no disponibles':r.records+' registros'}</span><span>{r.reviewed} referentes revisados</span><span>{r.higher==null?'Pisos básicos sin dato':r.higher+' con más pisos reportados'}</span></div>)}</div>
      {m.atlas_url&&<p><a className="sf-primary sf-atlas-link" href={m.atlas_url} target="_blank" rel="noopener noreferrer">Comparar en Atlas Quito ↗</a></p>}
      {layer.context_image&&<details open><summary>Vista ampliada de referentes a 2 km</summary><img className="sf-location-map" loading="lazy" src={imgSrc(layer.context_image)} alt="Referentes inmobiliarios en radios de 500 metros y 2 kilómetros"/></details>}
      <p className="sf-source-note">{m.origin} · {m.reviewed_date||'Fecha no disponible'}. Los niveles documentados no son licencias ni evidencia de obras actuales por sí solos.</p>
      <div className="sf-atlas-projects">{[...(m.reviewed||[]),...(m.unlocated||[])].map(p=><details key={p.id} open><summary>{p.map_label?p.map_label+'. ':''}{p.name} · {p.distance_m==null?'Sin coordenadas':(p.distance_m/1000).toFixed(2)+' km'} · {p.levels==null?'Pisos sin dato':p.levels+' pisos reportados'}</summary><p><strong>{p.status}</strong> · {p.status_note}</p><p>{p.level_note}</p><p className="sf-source-note">{p.location_note}</p>{p.units!=null&&<p>{p.units} unidades reportadas</p>}{p.asking_from_usd!=null&&<p>Oferta desde USD {fmt(p.asking_from_usd)} · {p.area_note}</p>}{p.sales_sold!=null&&p.sales_total>0&&<p>Ventas acumuladas: {p.sales_sold}/{p.sales_total} ({(100*p.sales_sold/p.sales_total).toFixed(1)}%); no tasa mensual.</p>}{p.zoning?.map((z,i)=><p key={i}><strong>PUGS al punto:</strong> {z.cod_uso_pr} · {z.cod_edi_ba} · básico {z.pisos_ba} / máximo {z.pisos_gm} · {z.tratamient}. {p.zoning_note}</p>)}<ul>{p.sources.map((src,i)=><li key={i}><a href={src.url} target="_blank" rel="noopener noreferrer">{src.label} ↗</a></li>)}</ul></details>)}</div>
      {m.candidates?.length>0&&<details><summary>Registros candidatos (primeros {m.candidates.length}; no proyectos únicos)</summary><div className="sf-batch-scroll"><table><thead><tr><th>Registro</th><th>Distancia</th><th>Estado original</th><th>Fecha</th></tr></thead><tbody>{m.candidates.map((p,i)=><tr key={i}><td>{p.source?<a href={p.source} target="_blank" rel="noopener noreferrer">{p.name}</a>:p.name}</td><td>{(p.distance_m/1000).toFixed(2)} km</td><td>{p.stage||'Sin dato'}</td><td>{p.asOf||'Sin fecha'}</td></tr>)}</tbody></table></div></details>}
      <p className="sf-source-note">No extrapolar alturas de otro predio. Verificar el IRM y las licencias específicas antes de incluir pisos adicionales en proyecciones de inversión.</p>
    </div>}
    {m.classes&&<div className="sf-bars" aria-label="Distribución de pendientes por celdas"><div className="sf-bar-track">{m.classes.map((c,i)=><i key={c.label} style={{width:c.percent+'%',background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>)}</div><div className="sf-bar-labels">{m.classes.map((c,i)=><span key={c.label}><i style={{background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>{c.label} · {c.percent}%</span>)}</div></div>}
    {Array.isArray(m.hits)&&m.hits.length>0&&<details><summary>Ver intersecciones y atributos ({m.hits.length})</summary><ul>{m.hits.map((h,i)=><li key={i}><strong>{h.class}</strong>{h.area_percent!=null?' · '+h.area_percent+'% de superficie por clase':' · punto de referencia'}{Object.entries(h.attributes||{}).map(([k,v])=><div key={k}>{k}: {v}</div>)}</li>)}</ul></details>}
    {Array.isArray(m.sources)&&m.sources.length>0&&<details open><summary>Estadísticas por fuente y ámbito</summary>{m.sources.map(source=><div key={source.label} style={{marginTop:12}}><strong>{source.label}</strong>{[['region','Buffer 500 m'],['parcel','Predio']].map(([key,label])=>{const v=source[key];return <p key={key}><b>{label}:</b> {v.sufficient?(layer.key==='elevation'?fmt(v.elevation_min_m,' m')+'–'+fmt(v.elevation_max_m,' m')+' · desnivel '+fmt(v.relief_m,' m'):'Mediana '+fmt(v.slope_median_pct,'%')+' · celdas ≥30%: '+fmt(v.slope_gt30_cell_pct,'%'))+' · '+v.cells+' celdas válidas · cobertura '+fmt(v.coverage_percent,'%'):'Celdas o cobertura insuficientes'}</p>})}<p className="sf-source-note">{source.note}</p><a href={source.source} target="_blank" rel="noopener noreferrer">Fuente ↗</a></div>)}</details>}
    {layer.comparison_image&&<details open><summary>Comparar mapa: {layer.comparison_label}</summary><img className="sf-location-map" loading="lazy" src={imgSrc(layer.comparison_image)} alt={'Mapa comparativo de '+layer.title+' de '+layer.comparison_label}/><p className="sf-source-note">{layer.comparison_detail}</p><a href={layer.comparison_source} target="_blank" rel="noopener noreferrer">Consultar fuente comparativa ↗</a></details>}
    {layer.profile_image&&<details open={layer.key==='elevation'}><summary>{layer.key==='elevation'?'Ver perfiles regionales oeste–este y sur–norte':'Ver perfil geotécnico histórico cercano (USCS y SPT)'}</summary><img className="sf-location-map" loading="lazy" src={imgSrc(layer.profile_image)} alt={layer.key==='elevation'?'Perfiles de elevación regional con celdas del predio destacadas':'Perfil histórico de intervalos USCS y resultados SPT del sitio de origen, no del predio'}/></details>}
    {Array.isArray(m.sites)&&m.sites.length>0&&<details><summary>Ver observaciones geotécnicas seleccionadas ({m.sites.length})</summary><p>Datos de sitios históricos cercanos, no ensayos del predio. Profundidades referidas al terreno de origen.</p>{m.sites.map(site=><details key={site.id} style={{marginTop:8}}><summary>{site.map_label}. {site.id} · {fmt(site.distance_m,' m')}</summary><p>Profundidad final registrada: {fmt(site.final_depth_m,' m')}. Referencia: {site.source_ref||'No informada'}. {site.location_note}</p>{[
      ['geology','Descripción litológica',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+v.description],
      ['uscs','Clasificación USCS',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+v.class],
      ['spt','SPT',v=>fmt(v.depth_m,' m')+': N='+fmt(v.n)+', N60='+fmt(v.n60)],
      ['vs30','Vs30',v=>fmt(v.value_m_s,' m/s')+' · '+(v.note||'Método no indicado')],
      ['moisture','Humedad histórica de muestra',v=>fmt(v.depth_m,' m')+': '+fmt(v.moisture_pct,'%')],
      ['velocity','Velocidad de onda S',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+fmt(v.value_m_s,' m/s')]
    ].map(([key,label,render])=>site.records[key]?.length>0&&<div key={key}><strong>{label}</strong><ul>{site.records[key].map((v,i)=><li key={i}>{render(v)}</li>)}</ul></div>)}</details>)}</details>}
    <p className="sf-source-note">{layer.detail}</p>
    <a href={layer.source} target="_blank" rel="noopener noreferrer">Consultar fuente ↗</a>
  </article>
}
export default function SiteFeasibility({api,initialFile}){
  const [files,setFiles]=useState(initialFile?[initialFile]:[]);
  const [project,setProject]=useState('apartments');
  const [job,setJob]=useState(null);
  const [selected,setSelected]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const [stopping,setStopping]=useState(false);
  const req=useRef(null), seq=useRef(0), token=useRef(null);
  useEffect(()=>{
    // Delay the mount kick-off so StrictMode's test remount cannot submit twice.
    const t=initialFile?setTimeout(()=>run([initialFile],'apartments'),0):null;
    return()=>{clearTimeout(t);seq.current++;req.current?.abort()};
  },[]);
  useEffect(()=>{if(!busy)return;const t=setInterval(()=>setElapsed(v=>v+1),1000);return()=>clearInterval(t)},[busy]);
  async function run(chosen,scenario,example=false){
    const issue=example?'':territorialFileError(chosen);
    if(issue){setError(issue);setJob(null);return}
    const controller=new AbortController();req.current?.abort();req.current=controller;
    const id=++seq.current;
    token.current=null;setBusy(true);setElapsed(0);setError('');setJob(null);setSelected(0);setStopping(false);
    const timeout=setTimeout(()=>controller.abort(),20*60*1000);
    try{
      const response=await fetch(api+'/api/site-feasibility/jobs',{method:'POST',body:territorialForm(example?[]:chosen,scenario,example),signal:controller.signal});
      const data=await response.json();
      if(!response.ok||!data.job_id)throw new Error(typeof data.detail==='string'?data.detail:'No se pudo iniciar el estudio territorial.');
      token.current=data.job_id;
      for(;;){
        const statusResponse=await fetch(api+'/api/site-feasibility/jobs/'+encodeURIComponent(data.job_id),{signal:controller.signal,cache:'no-store'});
        const current=await statusResponse.json();
        if(!statusResponse.ok||!Array.isArray(current.entries))throw new Error(current.detail||'No se pudo consultar el avance.');
        if(id!==seq.current)return;
        setJob(current);
        if(current.status!=='processing'){const done=completedResults(current);setSelected(done[0]?.index??0);break}
        await new Promise(resolve=>setTimeout(resolve,2000));
        if(controller.signal.aborted)return;
      }
    }catch(e){if(id===seq.current)setError(controller.signal.aborted?'La consulta superó el tiempo de espera de esta página. Vuelve a cargar los IRM si es necesario.':e.message||'No se pudo conectar con el servicio territorial.')}
    finally{clearTimeout(timeout);if(id===seq.current){setBusy(false);setStopping(false)}}
  }
  async function stop(){
    if(!token.current)return;
    setStopping(true);
    try{
      const response=await fetch(api+'/api/site-feasibility/jobs/'+encodeURIComponent(token.current),{method:'DELETE'});
      if(!response.ok)throw new Error();
    }catch{setStopping(false);setError('No se pudo pedir la cancelación. El estudio puede continuar en el servidor.')}
  }
  const completed=completedResults(job);
  const result=completed.find(e=>e.index===selected)?.result;
  const count=result?.layers.filter(l=>l.status==='available').length||0;
  return <section className="sf-workspace">
    <header className="sf-hero">
      <div><p className="sf-kicker">PREDIOAI · DESARROLLO INMOBILIARIO</p><h1>Análisis territorial</h1><p>Evalúa el terreno antes de diseñar. Cruza el IRM con catastro, imágenes satelitales, relieve, geología, evidencia geotécnica, amenazas y accesos para orientar un anteproyecto.</p></div>
      <span className="sf-hero-tag">Quito · Prefactibilidad</span>
    </header>
    <div className="sf-intake">
      <div><h2>Iniciar estudio</h2><p>Utiliza un IRM con texto seleccionable. No necesitas adjuntar planos arquitectónicos.</p>
        <label htmlFor="sf-project">Tipo de proyecto</label><select id="sf-project" value={project} disabled={busy} onChange={e=>{setProject(e.target.value);if(files.length)run(files,e.target.value);else setJob(null)}}>{projects.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
      </div>
      <div><label htmlFor="sf-irm">Informes de Regulación Metropolitana (PDF)</label><input id="sf-irm" type="file" multiple accept=".pdf,application/pdf" disabled={busy} onChange={e=>{const chosen=Array.from(e.target.files||[]);if(chosen.length){setFiles(chosen);run(chosen,project)}}}/>
      <p className="sf-privacy">Hasta 5 archivos, 15 MB por IRM y 30 MB en conjunto. La carga inicia automáticamente el análisis en el servidor.</p>
      {files.length>0&&<ul className="sf-file-list">{files.map((f,i)=><li key={i}>{f.name}</li>)}</ul>}
      <div className="sf-actions"><button type="button" className="sf-primary" disabled={busy||!files.length} onClick={()=>run(files,project)}>Volver a analizar</button><button type="button" className="sf-secondary" disabled={busy} onClick={()=>{setFiles([]);run([],project,true)}}>Probar predio 247315</button></div>
      <p className="sf-privacy">Se conservan temporalmente resultados técnicos, no el IRM original ni datos del titular. Descarga los PDF antes de salir.</p></div>
    </div>
    {busy&&<div className="sf-working" role="status"><span className="sf-spinner"/><div><strong>{stopping?'Deteniendo después del predio actual…':'Estudio automático en proceso'}</strong><p>{job?job.finished_count+' de '+job.total+' IRM procesados · '+(job.current_index!=null?'Analizando IRM '+(job.current_index+1):'Preparando informes'):'Leyendo IRM y verificando archivos'} ({elapsed} s)</p><progress max={job?.total||1} value={job?.finished_count||0}/></div><button type="button" className="sf-secondary" disabled={stopping||!job} onClick={stop}>Detener</button></div>}
    {error&&<div className="sf-error" role="alert">{error}</div>}
    {!job&&!busy&&<div className="sf-empty"><h2>De la información municipal al estudio del sitio</h2><div className="sf-empty-grid"><div><strong>Localización</strong><p>Identifica el predio y su límite catastral.</p></div><div><strong>Evidencia territorial</strong><p>Visualiza mapas y cruces de fuentes geográficas.</p></div><div><strong>Informe</strong><p>Descarga hallazgos y recomendaciones de revisión en PDF.</p></div></div></div>}
    {job&&<section className="sf-batch" aria-label="Resumen de estudios">
      <div className="sf-result-head"><div><h2>{job.total===1?'Estado del estudio':'Comparación de predios'}</h2><p>{job.finished_count} de {job.total} IRM procesados · {completed.length} informes disponibles</p></div>{job.pdf&&<button type="button" className="sf-primary" onClick={()=>downloadPdf(job.pdf,'PredioAI_Informe_Territorial_Conjunto.pdf')}>↓ Descargar {job.total===1?'informe conjunto':'PDF conjunto'}</button>}</div>
      {job.warning&&<p role="alert">{job.warning}</p>}
      <div className="sf-batch-scroll"><table><thead><tr><th>IRM / predio</th><th>Estado</th><th>Área catastral</th><th>Desnivel predial</th><th>Pendiente mediana</th><th>Geología superficial</th><th>SPT cercano</th><th>Imagen RGB</th><th>Informe</th></tr></thead><tbody>{job.entries.map(e=>{
        const r=e.result;const hits=layerMetric(r,'geology','hits');
        const status={pending:'En espera',processing:'Procesando',completed:'Completado',failed:'No disponible',duplicate:'Duplicado',cancelled:'Cancelado'}[e.status]||e.status;
        return <tr key={e.index} className={r&&selected===e.index?'sf-selected':''}><th scope="row">{r?<button type="button" className="sf-batch-select" aria-pressed={selected===e.index} onClick={()=>setSelected(e.index)}>Predio {e.predio}</button>:e.predio?'Predio '+e.predio:'IRM '+(e.index+1)}{e.error&&<small>{e.error}</small>}</th><td>{status}</td><td>{fmt(r?.parcel?.area_m2,' m²')}</td><td>{fmt(layerMetric(r,'elevation','relief_m'),' m')}</td><td>{fmt(layerMetric(r,'slope','slope_median_pct'),'%')}</td><td>{hits?.map(h=>h.class).join(', ')||'—'}</td><td>{fmt(layerMetric(r,'subsurface','nearest_spt_m'),' m')}</td><td>{layerMetric(r,'imagery','acquisition_date')||'—'}</td><td>{r&&<button type="button" className="sf-secondary" onClick={()=>downloadReport(r)}>PDF</button>}</td></tr>
      })}</tbody></table></div>
      {completed.length>1&&<p className="sf-source-note">Selecciona un predio para revisar las capas y recomendaciones. La comparación no presupone unificación de terrenos ni una clasificación de inversión.</p>}
    </section>}
    {result&&<>
      <div className="sf-result-head">
        <div><p className="sf-kicker">ESTUDIO · {result.irm.date||'Fecha IRM no detectada'}</p><h2>Predio {result.irm.predio}</h2><p>{[result.irm.sector,result.irm.parish].filter(Boolean).join(' · ')} — {result.project}</p></div>
        <button type="button" className="sf-primary" onClick={()=>downloadReport(result)}>↓ Descargar informe PDF</button>
      </div>
      <div className="sf-alert"><strong>Prefactibilidad condicionada</strong><p>{result.conclusion} {count} de {result.layers.length} capas con evidencia cartográfica devuelta; consulta {result.generated_at.slice(0,10)}.</p></div>
      <div className="sf-overview">
        <div className="sf-panel"><h3>Localización</h3>{(result.layers.find(l=>l.key==='orthophoto')?.image||result.layers.find(l=>l.key==='imagery')?.image||result.map)?<img className="sf-location-map" src={imgSrc(result.layers.find(l=>l.key==='orthophoto')?.image||result.layers.find(l=>l.key==='imagery')?.image||result.map)} alt="Mapa del predio, punto referencial, escala y norte"/>:<p>Localización no disponible.</p>}<p>{result.parcel.note}</p>{result.reference&&<p className="sf-coordinate">{result.reference.latitude.toFixed(7)}, {result.reference.longitude.toFixed(7)} · WGS84</p>}<a href={result.parcel.source} target="_blank" rel="noopener noreferrer">Fuente catastral ↗</a>{result.satellite_url&&<p><a href={result.satellite_url} target="_blank" rel="noopener noreferrer">Abrir imagen satelital de mayor detalle en Google Maps ↗</a><small> · Visor externo; resolución y fecha dependen del proveedor.</small></p>}</div>
        <div className="sf-panel"><h3>Información del IRM</h3><dl className="sf-metrics">
          <Metric name="Área escritura" value={fmt(result.irm.area,' m²')}/><Metric name="Área catastral calculada" value={fmt(result.parcel.area_m2,' m²')}/>
          <Metric name="COS PB" value={fmt(result.irm.cos_pb,'%')}/><Metric name="COS total" value={fmt(result.irm.cos_total,'%')}/>
          <Metric name="Pisos básicos" value={fmt(result.irm.floors)}/><Metric name="Pisos de edificabilidad máxima" value={result.irm.general_max_status==='not_assigned'?'No asignada':fmt(result.irm.general_max_floors)}/><Metric name="Altura" value={fmt(result.irm.height,' m')}/>
          <Metric name="Ocupación teórica PB" value={fmt(result.capacity.footprint_m2,' m²')}/><Metric name="Área computable teórica" value={fmt(result.capacity.total_m2,' m²')}/>
        </dl><p><strong>Uso declarado:</strong> {fmt(result.irm.land_use)}</p><p className="sf-source-note">Capacidad matemática sobre área de escritura, antes de afectaciones. No representa edificabilidad autorizada.</p>{result.irm.flags.length>0&&<ul className="sf-flags">{result.irm.flags.map(f=><li key={f}>{f}</li>)}</ul>}</div>
      </div>
      <section className="sf-recommendations"><h2>Recomendaciones para el proyecto</h2><div className="sf-rec-grid">{result.recommendations.map((r,i)=><article key={i}><span className={'sf-status '+r.level}>{labels[r.level]}</span><h3>{r.title}</h3><p>{r.text}</p></article>)}</div></section>
      {sections.map(([heading,keys])=><section className="sf-layer-section" key={heading}><h2>{heading}</h2><div className="sf-layer-grid">{keys.map(k=>result.layers.find(l=>l.key===k)).filter(Boolean).map(l=><LayerCard key={result.irm.predio+'-'+l.key} layer={l}/>)}</div></section>)}
      <div className="sf-report-footer"><div><h2>Informe de prefactibilidad</h2><p>Incluye mapas, variables del IRM, resultados disponibles, fuentes, limitaciones y próximos pasos de revisión.</p></div><button type="button" className="sf-primary" onClick={()=>downloadReport(result)}>↓ Descargar informe PDF</button></div>
    </>}
  </section>
}
