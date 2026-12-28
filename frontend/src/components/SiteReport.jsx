import React, {useRef, useState} from 'react';
import {
  ArrowUpRight, Building2, ChevronDown, CircleAlert, Download, FileText, Layers, ListChecks,
  MapPin, Mountain, Plus, ShieldAlert, X, ZoomIn
} from 'lucide-react';
import {completedResults, layerMetric} from '../territorialWorkflow.js';

const topics=[
  ['summary','Resumen','Summary',FileText,[]],
  ['recommendations','Pasos a seguir','Next steps',ListChecks,[]],
  ['maps','Ubicación e imágenes','Location and imagery',MapPin,['cadastre_context','orthophoto','imagery']],
  ['atlas','Proyectos cercanos','Nearby projects',Building2,['atlas_precedents']],
  ['terrain','Relieve y pendiente','Elevation and slope',Mountain,['elevation','slope']],
  ['underground','Geología y subsuelo','Geology and subsurface',Layers,['subgrade','subsurface','geology','geology_detail','deposits','faults']],
  ['risks','Riesgos y accesos','Hazards and access',ShieldAlert,['landslide','flood','subsidence','volcanic','ashfall','road_main','road_local','road_projected','road_approved','water','ravine','moisture']]
];
const statusLabels={
  available:['Consultado','Available'],no_features:['Sin coincidencias','No features returned'],
  unavailable:['No disponible','Unavailable'],required:['Requisito','Required'],
  review:['Revisión técnica','Technical review'],potential:['Potencial preliminar','Preliminary potential'],
  pending:['En espera','Waiting'],processing:['Procesando','Processing'],completed:['Completado','Completed'],
  failed:['No disponible','Unavailable'],duplicate:['Duplicado','Duplicate'],cancelled:['Cancelado','Canceled']
};
const label=(key,t)=>statusLabels[key]?t(...statusLabels[key]):key;
const fmt=(v,unit='')=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('es-EC',{maximumFractionDigits:2})+unit:(v||'—');
const imgSrc=data=>'data:image/png;base64,'+data;

function downloadPdf(pdf,filename){
  const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function downloadReport(result){downloadPdf(result.pdf,'PredioAI_Informe_Territorial_'+result.irm.predio+'.pdf')}
function Metric({name,value}){return <div><dt>{name}</dt><dd>{value}</dd></div>}

function Source({href,children}) {
  return href?<a className="sf-source" href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={15} aria-hidden="true"/></a>:null;
}

function MapImage({data,title,t}){
  const dialog=useRef(null);
  if(!data)return null;
  return <>
    <button type="button" className="sf-map-button" onClick={()=>dialog.current?.showModal()}
      aria-haspopup="dialog" aria-label={t('Ampliar mapa de ','Enlarge map of ')+title}>
      <img loading="lazy" src={imgSrc(data)} alt={title}/>
      <span><ZoomIn size={18} aria-hidden="true"/></span>
    </button>
    <dialog ref={dialog} className="sf-lightbox" aria-label={title} onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <div><strong>{title}</strong><button type="button" className="sf-secondary" onClick={()=>dialog.current.close()}><X size={18}/>{t('Cerrar mapa','Close map')}</button></div>
      <img loading="lazy" src={imgSrc(data)} alt={title}/>
    </dialog>
  </>;
}

function Atlas({layer,t}){
  const m=layer.metrics;
  const projects=[...(m.reviewed||[]),...(m.unlocated||[])];
  const [expanded,setExpanded]=useState(null);
  return <div className="sf-atlas">
    <div className="sf-atlas-rings">
      {m.rings.map(r=><div key={r.radius_m}>
        <strong>{r.radius_m<1000?r.radius_m+' m':r.radius_m/1000+' km'}</strong>
        <span>{r.records==null?t('Sin datos de registros','Records unavailable'):r.records+t(' registros',' records')}</span>
        <span>{r.reviewed+t(' proyectos revisados',' reviewed projects')}</span>
        <span>{r.higher==null?t('Sin altura de referencia','No baseline height'):r.higher+t(' con más pisos reportados',' with more reported floors')}</span>
      </div>)}
    </div>
    <p className="sf-source-note">{t('Los radios se miden desde el punto del IRM e incluyen los radios menores. Un proyecto puede tener varios registros. Las alturas publicadas no conceden derechos para este predio.', 'Radii start at the IRM point and include smaller radii. Multiple records can refer to one project. Advertised heights confer no development rights on this parcel.')}</p>
    {projects.length>0&&<>
      <p className="sf-source-note">{t('Selecciona un proyecto para revisar sus fuentes, fechas y datos de obra.','Select a project for sources, dates and construction details.')}</p>
      <div className="sf-scroll" tabIndex={0} role="region" aria-label={t('Comparación de proyectos','Project comparison')}>
        <table className="sf-projects-table">
          <thead><tr><th>{t('Proyecto','Project')}</th><th>{t('Distancia','Distance')}</th><th>{t('Pisos reportados','Reported floors')}</th><th>{t('Estado según fuente','Reported status')}</th><th>{t('Precio desde','From')}</th></tr></thead>
          <tbody>{projects.map(p=>{
            const open=p.id===expanded;
            return <React.Fragment key={p.id}>
              <tr className={open?'sf-selected':''}>
                <th scope="row"><button type="button" className="sf-project-name" aria-expanded={open} onClick={()=>setExpanded(open?null:p.id)}>
                  <ChevronDown aria-hidden="true" size={16}/>{p.map_label?p.map_label+'. ':''}{p.name}
                </button></th>
                <td data-title={t('Distancia','Distance')}>{p.distance_m==null?t('Sin coordenadas','Unlocated'):fmt(p.distance_m/1000,' km')}</td>
                <td data-title={t('Pisos reportados','Reported floors')}>{fmt(p.levels)}</td>
                <td data-title={t('Estado','Status')}>{fmt(p.status)}</td>
                <td data-title={t('Precio desde','From')}>{p.asking_from_usd!=null?'USD '+fmt(p.asking_from_usd):'—'}</td>
              </tr>
              {open&&<tr><td className="sf-project-detail" colSpan="5">
                <p>{p.status_note}</p><p>{p.level_note}</p><p>{p.location_note}</p>
                {p.units!=null&&<p>{p.units+t(' unidades reportadas',' reported units')} {p.area_note&&' · '+p.area_note}</p>}
                {p.units==null&&p.area_note&&<p>{p.area_note}</p>}
                {p.sales_sold!=null&&p.sales_total>0&&<p>{t('Ventas acumuladas','Cumulative sales')} · {p.sales_sold}/{p.sales_total} ({fmt(100*p.sales_sold/p.sales_total,'%')}) · {t('No equivale a una tasa mensual.','This is a cumulative figure.')}</p>}
                {p.zoning?.map((z,i)=><p key={i}><strong>{t('PUGS en el punto','PUGS at map point')}</strong> · {z.cod_uso_pr} · {z.cod_edi_ba} · {t('básico','basic')} {z.pisos_ba} / {t('máximo','maximum')} {z.pisos_gm} · {z.tratamient}. {p.zoning_note}</p>)}
                <div className="sf-links">{p.sources?.map((src,i)=><Source key={i} href={src.url}>{src.label}</Source>)}</div>
              </td></tr>}
            </React.Fragment>
          })}</tbody>
        </table>
      </div>

    </>}
    <div className="sf-links"><Source href={m.atlas_url}>{t('Comparar en Atlas Quito','Compare in Atlas Quito')}</Source><Source href={m.zoning_source}>{t('Consultar PUGS municipal','Municipal PUGS map')}</Source></div>
    <div className="sf-atlas-maps">
      {[['context_image','2 km'],['image','5 km']].map(([key,radius])=>layer[key]&&<MapImage key={key} t={t} data={layer[key]} title={t('Proyectos a ','Projects within ')+radius}/>)}
    </div>
    <p className="sf-source-note">{m.origin} · {m.reviewed_date||t('Sin fecha','Undated')}</p>
    {m.candidates?.length>0&&<details><summary>{t('Registros por verificar','Unverified records')} ({m.candidates.length})</summary>
      <div className="sf-scroll" tabIndex={0} role="region" aria-label={t('Registros cercanos','Nearby records')}><table>
        <thead><tr><th>{t('Registro','Record')}</th><th>{t('Distancia','Distance')}</th><th>{t('Estado original','Original status')}</th><th>{t('Fecha','Date')}</th></tr></thead>
        <tbody>{m.candidates.map((p,i)=><tr key={i}><td>{p.source?<Source href={p.source}>{p.name}</Source>:p.name}</td><td>{fmt(p.distance_m/1000,' km')}</td><td>{fmt(p.stage)}</td><td>{fmt(p.asOf)}</td></tr>)}</tbody>
      </table></div></details>}
  </div>
}

function LayerCard({layer,t}){
  const [clipped,setClipped]=useState(false);
  const display=clipped&&layer.parcel_image?layer.parcel_image:layer.image;
  const m=layer.metrics||{};
  const atlas=layer.key==='atlas_precedents'&&m.rings;
  return <article className="sf-panel sf-layer">
    <div className="sf-layer-head"><h3>{layer.title}</h3><span className={'sf-status '+layer.status}>{label(layer.status,t)}</span></div>
    <p className="sf-layer-summary">{layer.summary}</p>
    {layer.parcel_image&&<div className="sf-view-switch" role="group" aria-label={t('Extensión del mapa','Map extent')}>
      <button type="button" aria-pressed={!clipped} onClick={()=>setClipped(false)}>{t('Entorno','Surroundings')}</button>
      <button type="button" aria-pressed={clipped} onClick={()=>setClipped(true)}>{t('Solo predio','Parcel only')}</button>
    </div>}
    {atlas?<Atlas layer={layer} t={t}/>:<MapImage data={display} title={layer.title} t={t}/>}
    {m.classes&&<div className="sf-bars" aria-label="Distribución de pendientes por celdas"><div className="sf-bar-track">{m.classes.map((c,i)=><i key={c.label} style={{width:c.percent+'%',background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>)}</div><div className="sf-bar-labels">{m.classes.map((c,i)=><span key={c.label}><i style={{background:['#468364','#a3bb75','#e8cd79','#d69155','#a84b42'][i]}}/>{c.label} · {c.percent}%</span>)}</div></div>}
    {Array.isArray(m.hits)&&m.hits.length>0&&<details><summary>{t('Ver intersecciones y atributos','Intersections and attributes')} ({m.hits.length})</summary><ul>{m.hits.map((h,i)=><li key={i}><strong>{h.class}</strong>{h.area_percent!=null?' · '+h.area_percent+'% de superficie por clase':' · punto de referencia'}{Object.entries(h.attributes||{}).map(([k,v])=><div key={k}>{k}: {v}</div>)}</li>)}</ul></details>}
    {Array.isArray(m.sources)&&m.sources.length>0&&<details><summary>{t('Estadísticas por fuente y ámbito','Statistics by source and area')}</summary>{m.sources.map(source=><div key={source.label} style={{marginTop:12}}><strong>{source.label}</strong>{[['region','Buffer 500 m'],['parcel','Predio']].map(([key,label])=>{const v=source[key];return <p key={key}><b>{label}:</b> {v.sufficient?(layer.key==='elevation'?fmt(v.elevation_min_m,' m')+'–'+fmt(v.elevation_max_m,' m')+' · desnivel '+fmt(v.relief_m,' m'):'Mediana '+fmt(v.slope_median_pct,'%')+' · celdas ≥30%: '+fmt(v.slope_gt30_cell_pct,'%'))+' · '+v.cells+' celdas válidas · cobertura '+fmt(v.coverage_percent,'%'):'Celdas o cobertura insuficientes'}</p>})}<p className="sf-source-note">{source.note}</p><a href={source.source} target="_blank" rel="noopener noreferrer">Fuente ↗</a></div>)}</details>}
    {layer.comparison_image&&<details><summary>{t('Comparar mapa','Compare map')} · {layer.comparison_label}</summary><MapImage data={layer.comparison_image} title={layer.title+' · '+layer.comparison_label} t={t}/><p className="sf-source-note">{layer.comparison_detail}</p><a href={layer.comparison_source} target="_blank" rel="noopener noreferrer">Consultar fuente comparativa ↗</a></details>}
    {layer.profile_image&&<details><summary>{layer.key==='elevation'?'Ver perfiles regionales oeste–este y sur–norte':'Ver perfil geotécnico histórico cercano (USCS y SPT)'}</summary><MapImage data={layer.profile_image} title={layer.key==='elevation'?'Perfiles de elevación regional con celdas del predio destacadas':'Perfil histórico de intervalos USCS y resultados SPT del sitio de origen, no del predio'} t={t}/></details>}
    {Array.isArray(m.sites)&&m.sites.length>0&&<details><summary>{t('Observaciones geotécnicas','Geotechnical observations')} ({m.sites.length})</summary><p>Datos de sitios históricos cercanos, no ensayos del predio. Profundidades referidas al terreno de origen.</p>{m.sites.map(site=><details key={site.id} style={{marginTop:8}}><summary>{site.map_label}. {site.id} · {fmt(site.distance_m,' m')}</summary><p>Profundidad final registrada: {fmt(site.final_depth_m,' m')}. Referencia: {site.source_ref||'No informada'}. {site.location_note}</p>{[
      ['geology','Descripción litológica',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+v.description],
      ['uscs','Clasificación USCS',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+v.class],
      ['spt','SPT',v=>fmt(v.depth_m,' m')+': N='+fmt(v.n)+', N60='+fmt(v.n60)],
      ['vs30','Vs30',v=>fmt(v.value_m_s,' m/s')+' · '+(v.note||'Método no indicado')],
      ['moisture','Humedad histórica de muestra',v=>fmt(v.depth_m,' m')+': '+fmt(v.moisture_pct,'%')],
      ['velocity','Velocidad de onda S',v=>fmt(v.top_m,' m')+'–'+fmt(v.base_m,' m')+': '+fmt(v.value_m_s,' m/s')]
    ].map(([key,label,render])=>site.records[key]?.length>0&&<div key={key}><strong>{label}</strong><ul>{site.records[key].map((v,i)=><li key={i}>{render(v)}</li>)}</ul></div>)}</details>)}</details>}
    <details className="sf-method"><summary>{t('Fuente y limitaciones','Source and limitations')}</summary>
      <p>{layer.detail}</p><Source href={layer.source}>{t('Consultar fuente','Open source')}</Source>
    </details>
  </article>
}

function Overview({result,t,onTopic}){
  const {irm,parcel,capacity,layers,reference}=result;
  const location=layers.find(l=>l.key==='orthophoto'&&l.image)||layers.find(l=>l.key==='imagery'&&l.image);
  const cover=location?.image||result.map;
  const max=irm.general_max_status==='not_assigned'?t('No asignada','Unassigned'):fmt(irm.general_max_floors);
  return <>
    <div className="sf-overview sf-panel">
      <div>
        <h3>{t('Datos del IRM','IRM figures')}</h3>
        <dl className="sf-metrics">
          <Metric name={t('Área según escritura','Deed area')} value={fmt(irm.area,' m²')}/>
          <Metric name={t('Altura','Height')} value={fmt(irm.height,' m')}/>
          <Metric name={t('Pisos básicos','Basic floors')} value={fmt(irm.floors)}/>
          <Metric name={t('Edificabilidad máxima en pisos','Maximum floors')} value={max}/>
        </dl>
        <p>{fmt(irm.land_use)}</p>
        <details>
          <summary>{t('Ver superficie y ocupación del suelo','View area and site coverage')}</summary>
          <dl className="sf-metrics">
            <Metric name={t('Área catastral calculada','Calculated cadastral area')} value={fmt(parcel.area_m2,' m²')}/>
            <Metric name={t('Área gráfica del IRM','IRM mapped area')} value={fmt(irm.graphic_area,' m²')}/>
            <Metric name={t('COS en planta baja','Ground floor coverage')} value={fmt(irm.cos_pb,'%')}/>
            <Metric name={t('COS total','Total COS')} value={fmt(irm.cos_total,'%')}/>
            <Metric name={t('Ocupación teórica en planta baja','Estimated ground floor area')} value={fmt(capacity.footprint_m2,' m²')}/>
            <Metric name={t('Área computable teórica','Estimated countable area')} value={fmt(capacity.total_m2,' m²')}/>
          </dl>
          <p className="sf-source-note">{t('El coeficiente de ocupación del suelo (COS) se aplica al área de escritura. La superficie final depende de las afectaciones y la revisión municipal.', 'The land use coefficient (COS) is applied to deed area. Final area depends on restrictions and municipal review.')}</p>
        </details>
      </div>
      <div>
        {cover?<MapImage data={cover} title={location?.title||t('Ubicación del predio','Parcel location')} t={t}/>:<p>{t('Localización no disponible.','Location unavailable.')}</p>}
        {location&&<p className="sf-source-note">{location.title} · {location.metrics?.acquisition_date||location.summary?.split(' · ')[0]}</p>}
        <details><summary>{t('Coordenadas y fuentes','Coordinates and sources')}</summary>
          {reference&&<p>{reference.latitude.toFixed(7)}, {reference.longitude.toFixed(7)} · WGS84</p>}
          <p>{parcel.note}</p>
          <div className="sf-links"><Source href={parcel.source}>{t('Fuente catastral','Cadastral source')}</Source>
          <Source href={result.satellite_url}>{t('Ver en Google Maps','Open Google Maps')}</Source></div>
        </details>
      </div>
    </div>
    {irm.flags?.length>0&&<aside className="sf-review">
      <CircleAlert aria-hidden="true" size={19}/>
      <div><h3>{t('Condiciones que debes revisar','Conditions to review')}</h3>
        <ul>{irm.flags.map(f=><li key={f}>{f}</li>)}</ul>
        <button type="button" className="sf-link" onClick={()=>onTopic('recommendations')}>{t('Ver pasos a seguir','See next steps')} →</button>
      </div>
    </aside>}
    <p className="sf-source-note">{result.conclusion} {layers.filter(l=>l.status==='available').length} {t('de','of')} {layers.length} {t('capas con datos','layers with data')} · {result.generated_at?.slice(0,10)}.</p>
  </>;
}

function Comparison({job,files,t,selected,onSelect}){
  return <section className="sf-panel sf-comparison">
    <div className="sf-row">
      <h2>{t('Comparación de predios','Compare parcels')}</h2>
      {job.pdf&&<button type="button" className="sf-secondary" onClick={()=>downloadPdf(job.pdf,'PredioAI_Informe_Territorial_Conjunto.pdf')}><Download size={16}/>{t('Descargar PDF conjunto','Download combined PDF')}</button>}
    </div>
    {job.warning&&<p role="alert">{job.warning}</p>}
    <p className="sf-scroll-hint">{t('Desliza la tabla para ver todos los indicadores.','Swipe the table to see all metrics.')}</p>
    <div className="sf-scroll" tabIndex={0} role="region" aria-label={t('Resumen de estudios','Study summary')}><table>
      <thead><tr>{[t('IRM / predio','IRM / parcel'),t('Estado','Status'),t('Área catastral','Cadastral area'),t('Desnivel','Relief'),t('Pendiente mediana','Median slope'),t('Geología','Geology'),t('SPT cercano','Nearby SPT'),t('Imagen RGB','RGB imagery'),'PDF'].map(v=><th key={v}>{v}</th>)}</tr></thead>
      <tbody>{job.entries.map(e=>{
        const r=e.result;
        const hits=layerMetric(r,'geology','hits');
        return <tr key={e.index} className={r&&selected===e.index?'sf-selected':''}>
          <th scope="row">{r?<button type="button" className="sf-link" aria-pressed={selected===e.index} onClick={()=>onSelect(e.index)}>{t('Predio','Parcel')} {e.predio}</button>:files[e.index]?.name||'IRM '+(e.index+1)}</th>
          <td>{label(e.status,t)}{e.error&&<small>{e.error}</small>}</td>
          <td>{fmt(r?.parcel?.area_m2,' m²')}</td><td>{fmt(layerMetric(r,'elevation','relief_m'),' m')}</td>
          <td>{fmt(layerMetric(r,'slope','slope_median_pct'),'%')}</td><td>{hits?.map(h=>h.class).join(', ')||'—'}</td>
          <td>{fmt(layerMetric(r,'subsurface','nearest_spt_m'),' m')}</td><td>{fmt(layerMetric(r,'imagery','acquisition_date'))}</td>
          <td>{r?.pdf&&<button type="button" className="sf-link" aria-label={'PDF · '+e.predio} onClick={()=>downloadReport(r)}><Download size={18}/></button>}</td>
        </tr>
      })}</tbody>
    </table></div>
    <p className="sf-source-note">{t('Elige un predio para ver su informe. La comparación mantiene cada terreno por separado.','Select a parcel to view its report. Parcels are assessed individually.')}</p>
  </section>
}

export default function SiteReport({t,language,job,files,example,onEdit}){
  const completed=completedResults(job);
  const [selected,setSelected]=useState(completed[0].index);
  const [topic,setTopic]=useState('summary');
  const result=completed.find(e=>e.index===selected).result;
  const {irm,layers}=result;
  const available=topics.filter(([key,,,Icon,keys])=>key==='summary'||(key==='recommendations'?result.recommendations.length:layers.some(l=>keys.includes(l.key))));
  const active=available.find(([k])=>k===topic)??available[0];
  const heading=useRef(null);
  function selectTopic(next){
    setTopic(next);
    if(heading.current?.getBoundingClientRect().top<90)heading.current.scrollIntoView({block:'start'});
  }
  return <>
    <div className="sf-row sf-tools">
      <span>{t('Análisis territorial','Site feasibility')}{example&&t(' · Ejemplo',' · Example')}</span>
      <button type="button" className="sf-link" onClick={onEdit}><Plus size={17}/>{t('Nuevo análisis','New analysis')}</button>
    </div>
    {job.total>1&&<Comparison {...{t,job,files,selected}} onSelect={index=>{setSelected(index);setTopic('summary')}}/>}
    <header className="sf-row sf-report-heading">
      <div>
        <h1>{t('Predio','Parcel')} {irm.predio}</h1>
        <p>{[irm.sector,irm.parish,result.project,irm.date?'IRM '+irm.date:null].filter(Boolean).join(' · ')}</p>
      </div>
      <button type="button" className="sf-primary" onClick={()=>downloadReport(result)} disabled={!result.pdf}>
        <Download size={18}/>{t('Descargar informe PDF','Download PDF report')}
      </button>
    </header>
    {language==='en'&&<p className="sf-source-note">Official data, technical findings and downloadable reports are in Spanish.</p>}
    <div className="sf-report-body" ref={heading}>
      <nav className="sf-topics" aria-label={t('Secciones del informe','Report sections')}>
        {available.map(([key,es,en,Icon])=>
          <button key={key} type="button" aria-current={active[0]===key?'true':undefined} onClick={()=>selectTopic(key)}>
            <Icon size={18} aria-hidden="true"/>{t(es,en)}
          </button>)}
      </nav>
      <div className="sf-mobile-topics">
        <label htmlFor="sf-topic">{t('Sección del informe','Report section')}</label>
        <select id="sf-topic" value={active[0]} onChange={e=>selectTopic(e.target.value)}>
          {available.map(([key,es,en])=><option key={key} value={key}>{t(es,en)}</option>)}
        </select>
      </div>
      <section className="sf-topic-body" key={selected+'-'+active[0]} aria-labelledby="sf-topic-title">
        <h2 id="sf-topic-title">{t(active[1],active[2])}</h2>
        {active[0]==='summary'?<Overview result={result} t={t} onTopic={selectTopic}/>
          :active[0]==='recommendations'?<div className="sf-panel sf-recommendations">
            {result.recommendations.map((r,i)=><article key={i}>
              <span className={'sf-status '+r.level}>{label(r.level,t)}</span>
              <h3>{r.title}</h3><p>{r.text}</p>
            </article>)}
          </div>:<>
            {active[0]==='risks'&&<p className="sf-source-note">{t('Una fuente sin coincidencias no excluye la presencia de riesgos.','A source with no matching features cannot rule out a hazard.')}</p>}
            <div className="sf-layer-grid">{active[4].map(k=>layers.find(l=>l.key===k)).filter(Boolean).map(l=><LayerCard key={l.key} layer={l} t={t}/>)}</div>
          </>}
      </section>
    </div>
    <p className="sf-expiry">{t('Descarga el PDF antes de salir. Los resultados se guardan temporalmente.','Download your PDF before leaving. Results are stored temporarily.')}</p>
  </>;
}
