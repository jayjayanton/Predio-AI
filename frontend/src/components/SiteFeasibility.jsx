import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft, ArrowRight, ChevronDown, CircleAlert,
  Info, LoaderCircle, LockKeyhole, RefreshCw, UploadCloud
} from 'lucide-react';
import {territorialFileError, territorialForm, completedResults} from '../territorialWorkflow.js';
import SiteReport from './SiteReport.jsx';
import {municipalIRM} from './Navigation.jsx';
import './SiteFeasibility.css';

const projects = [
  ['apartments', 'Conjunto de departamentos', 'Apartment complex'],
  ['housing', 'Vivienda residencial', 'Residential home'],
  ['subdivision', 'Urbanización / subdivisión', 'Subdivision'],
  ['commercial', 'Proyecto comercial', 'Commercial project'],
];

function Guide({t, onExample}) {
  const questions = [
    [t('¿Qué archivo necesito?', 'Which file do I need?'),
      t('Usa el Informe de Regulación Metropolitana (IRM) de Quito en PDF, con un número de predio y texto seleccionable. No necesitas planos. Los escaneos sin texto y los informes de más de 20 páginas no se pueden leer.',
        'Use a Quito Informe de Regulación Metropolitana (IRM) PDF with one parcel number and selectable text. You can start without plans. Scanned images and reports over 20 pages cannot be read.')],
    [t('¿Qué puedo construir?', 'What can I build?'),
      t('Verás los pisos y la altura que constan en el IRM, una estimación de superficie y los requisitos por revisar. El informe es preliminar. Confirma la normativa con el Municipio y el subsuelo con un especialista.',
        'Check the floors and height recorded in the IRM, estimated floor area and items to verify. Confirm zoning with the municipality and ground conditions with a specialist.')],
    [t('¿De dónde salen los mapas?', 'Where do maps come from?'),
      t('Se consulta el catastro de Quito, imágenes aéreas y satelitales, modelos de elevación y cartografía de riesgos y geología. Atlas Quito aporta proyectos cercanos. Cada tema muestra su fuente y cobertura.',
        'The study uses Quito cadastral records, aerial and satellite images, elevation models, and risk and geology maps. Atlas Quito provides nearby projects. Each topic lists sources and coverage.')],
    [t('¿Cómo comparo varios predios?', 'How do I compare parcels?'),
      t('Selecciona hasta cinco IRM a la vez. Podrás cambiar de predio y descargar cada informe o un PDF conjunto. Si repites un predio, se utilizará el primer archivo.',
        'Choose up to five IRMs together. Switch between parcels and download individual reports or a combined PDF. Only the first report for each parcel is used.')],
  ];
  return <aside className="sf-guide sf-panel">
    <h2>{t('Preguntas frecuentes', 'Frequently asked questions')}</h2>
    {questions.map(([title, answer],i)=><details key={title}>
      <summary>{title}<ChevronDown size={17} aria-hidden="true"/></summary>
      <p>{answer}</p>
      {i===0&&<a href={municipalIRM} className="sf-source" target="_blank" rel="noopener noreferrer">{t('Obtener el IRM en el portal municipal', 'Get your IRM from the city portal')} ↗</a>}
    </details>)}
    <div className="sf-example">
      <strong>{t('¿No tienes un IRM a mano?', 'No IRM handy?')}</strong>
      <p>{t('Explora un caso de Carmen Bajo con los datos del predio 247315.', 'Explore a real case in Carmen Bajo using parcel 247315.')}</p>
      <button type="button" className="sf-link" onClick={onExample}>{t('Probar con un ejemplo', 'Try an example')}<ArrowRight size={17} aria-hidden="true"/></button>
    </div>
  </aside>;
}

function Intake({t, project, setProject, run, previous, onBack, files, example, retry, error, showRetry}) {
  const [dragging, setDragging] = useState(false);
  const input = useRef(null);
  function choose(list) {
    if (list.length) run(Array.from(list), project);
  }
  return <>
    <header className="sf-heading">
      <h1>{t('Análisis territorial', 'Site feasibility')}</h1>
      <p>{t('Evalúa el potencial de un terreno en Quito y descarga un informe con mapas y recomendaciones.', 'Assess a parcel in Quito and download a report with maps and recommendations.')}</p>
    </header>
    {previous&&<div className="sf-back">
      <button type="button" className="sf-link" onClick={onBack}><ArrowLeft size={17}/>{t('Volver a los resultados anteriores', 'Back to previous results')}</button>
      <p className="sf-source-note">{t('Guarda el PDF antes de iniciar otro análisis. El nuevo estudio reemplazará al anterior.', 'Download your PDF first. A new study replaces the previous results.')}</p>
    </div>}
    <div className="sf-intake">
      <section className="sf-form sf-panel">
        {error&&<div className="sf-error" role="alert">
          <CircleAlert size={20} aria-hidden="true"/>
          <div>{error}{showRetry&&<button type="button" className="sf-link" onClick={retry}><RefreshCw size={15}/>{t('Reintentar', 'Retry')}</button>}</div>
        </div>}
        <label htmlFor="sf-project">{t('Tipo de proyecto', 'Project type')}</label>
        <select id="sf-project" value={project} onChange={e=>setProject(e.target.value)}>
          {projects.map(([value,es,en])=><option key={value} value={value}>{t(es,en)}</option>)}
        </select>
        {previous&&files.length>0&&!example&&<button type="button" className="sf-link sf-rerun" onClick={retry}>
          <RefreshCw size={16}/>{t('Volver a analizar', 'Analyze again')} · {files.length===1?files[0].name:files.length+' IRM'}
        </button>}
        <div className={'sf-drop'+(dragging?' sf-dragging':'')}
          onDragOver={e=>{e.preventDefault(); setDragging(true)}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDragging(false)}}
          onDrop={e=>{e.preventDefault();setDragging(false);choose(e.dataTransfer.files)}}>
          <UploadCloud aria-hidden="true" size={34} strokeWidth={1.7}/>
          <h2>{t('Sube tu IRM de Quito', 'Upload your Quito IRM')}</h2>
          <p id="sf-file-hint">{t('Arrastra aquí de 1 a 5 PDF con texto seleccionable.', 'Drop 1 to 5 PDFs with selectable text here.')}</p>
          <input ref={input} id="sf-irm" type="file" multiple accept=".pdf,application/pdf" hidden
            aria-label={t('Informes de Regulación Metropolitana', 'Quito IRM reports')}
            onChange={e=>{choose(e.target.files);e.target.value=''}}/>
          <button type="button" className="sf-primary" aria-describedby="sf-file-hint sf-limits sf-auto" onClick={()=>input.current.click()}>
            {t('Seleccionar PDF', 'Choose PDFs')}
          </button>
          <small id="sf-limits">{t('15 MB por archivo · 30 MB en total', '15 MB per file · 30 MB total')}</small>
        </div>
        <p id="sf-auto" className="sf-inline-note"><Info aria-hidden="true" size={16}/>{t('Al elegir los archivos, el análisis comienza automáticamente.', 'Analysis starts automatically when you choose the files.')}</p>
        <p className="sf-inline-note"><LockKeyhole aria-hidden="true" size={16}/>{t('El servidor procesa el IRM sin guardar el archivo original. Descarga el informe antes de salir.', 'The server processes your IRM without keeping the original file. Download your report before leaving.')}</p>
      </section>
      <Guide t={t} onExample={()=>run([],project,true)}/>
    </div>
  </>;
}

function jobError(message, t) {
  if (!message) return '';
  const translations = [
    [/1 a 5 IRM/, 'Select between one and five IRM PDFs.'],
    [/30 MB/, 'Your PDFs exceed 30 MB in total. Try fewer or smaller files.'],
    [/vacío/, 'The IRM file is empty. Choose another file.'],
    [/15 MB/, 'Choose a PDF no larger than 15 MB.'],
    [/formato PDF/, 'Choose an IRM in PDF format.'],
    [/otro estudio/, 'Another study is running. Try again in a moment.'],
    [/expiró/, 'The study expired or the service restarted. Please retry.'],
  ];
  return t(message, translations.find(([pattern])=>pattern.test(message))?.[1] || message);
}

function Processing({t, job, files, stopping, stop, elapsed, example}) {
  const total=job?.total||files.length||1;
  const finished=job?.finished_count??0;
  const current=job?.current_index;
  const title=stopping?t('Terminando el predio actual', 'Finishing the current parcel')
    :!job?t('Iniciando el análisis', 'Starting the analysis')
    :finished===total?t('Preparando los informes', 'Preparing reports')
    :t('Consultando datos del terreno', 'Checking site data');
  return <section className="sf-working sf-panel">
    <LoaderCircle className="sf-spinner" size={36} aria-hidden="true"/>
    <h1 role="status">{title}</h1>
    <p>{example?t('Ejemplo · Predio 247315', 'Example · Parcel 247315'):files[current??0]?.name}</p>
    <progress aria-label={t('Informes procesados', 'Reports processed')} max={total} value={finished>0?finished:undefined}/>
    <div className="sf-progress-line">
      <span aria-live="polite">{t(`${finished} de ${total} IRM procesados`, `${finished} of ${total} IRMs processed`)}</span>
      <span>{elapsed} s</span>
    </div>
    <p>{t('Deja esta página abierta. Las consultas a fuentes públicas pueden tardar varios minutos.', 'Keep this page open. Public data requests can take several minutes.')}</p>
    {total>1&&job&&<ul className="sf-queue">
      {job.entries.map(e=><li key={e.index}>
        <span>{files[e.index]?.name||'IRM '+(e.index+1)}</span>
        <strong>{{processing:t('En proceso','Processing'),pending:t('En espera','Waiting'),completed:t('Listo','Ready'),duplicate:t('Duplicado','Duplicate'),failed:t('No disponible','Unavailable'),cancelled:t('Cancelado','Canceled')}[e.status]||e.status}</strong>
      </li>)}
    </ul>}
    {total>1&&job&&!stopping&&<button type="button" className="sf-secondary" onClick={stop}>{t('Detener después de este predio', 'Stop after this parcel')}</button>}
  </section>;
}

export default function SiteFeasibility({api,initialFile,initialExample=false,language='es',onPhaseChange}) {
  const t=(es,en)=>language==='en'?en:es;
  const [files,setFiles]=useState(initialFile?[initialFile]:[]);
  const [project,setProject]=useState('apartments');
  const [example,setExample]=useState(false);
  const [job,setJob]=useState(null);
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [showRetry,setShowRetry]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const [stopping,setStopping]=useState(false);
  const req=useRef(null), seq=useRef(0), token=useRef(null);
  const root=useRef(null);
  const hasResult=completedResults(job).length>0;
  const screen=busy?'progress':hasResult&&!editing?'results':'form';
  const previousScreen=useRef(screen);
  const phase=busy?'busy':hasResult?'ready':'idle';
  useEffect(()=>{onPhaseChange?.(phase)},[phase,onPhaseChange]);
  useEffect(()=>{
    // Delay the mount kick-off so StrictMode cannot submit twice.
    const timer=initialExample||initialFile?setTimeout(()=>run(initialExample?[]:[initialFile],'apartments',initialExample),0):null;
    return()=>{clearTimeout(timer);seq.current++;req.current?.abort()};
  },[]);
  useEffect(()=>{
    if(!busy)return;
    const timer=setInterval(()=>setElapsed(v=>v+1),1000);
    return()=>clearInterval(timer);
  },[busy]);
  useEffect(()=>{
    if(previousScreen.current!==screen) {
      previousScreen.current=screen;
      if(!root.current?.getClientRects().length)return;
      root.current.focus({preventScroll:true});
      root.current?.scrollIntoView({block:'start'});
    }
  },[screen]);

  async function run(chosen,scenario,isExample=false){
    const issue=isExample?'':territorialFileError(chosen);
    if(issue){setError(issue);setShowRetry(false);if(!hasResult)setJob(null);return}
    const controller=new AbortController();req.current?.abort();req.current=controller;
    const id=++seq.current;
    token.current=null;
    setFiles(chosen);setExample(isExample);setBusy(true);setElapsed(0);setError('');setShowRetry(false);
    setJob(null);setEditing(false);setStopping(false);
    const timeout=setTimeout(()=>controller.abort(),20*60*1000);
    try{
      const response=await fetch(api+'/api/site-feasibility/jobs',{method:'POST',body:territorialForm(chosen,scenario,isExample),signal:controller.signal});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.job_id)throw new Error(typeof data.detail==='string'?data.detail:'');
      token.current=data.job_id;
      for(;;){
        const statusResponse=await fetch(api+'/api/site-feasibility/jobs/'+encodeURIComponent(data.job_id),{signal:controller.signal,cache:'no-store'});
        const current=await statusResponse.json().catch(()=>({}));
        if(!statusResponse.ok||!Array.isArray(current.entries))throw new Error(typeof current.detail==='string'?current.detail:'');
        if(id!==seq.current)return;
        setJob(current);
        if(current.status!=='processing')break;
        await new Promise(resolve=>setTimeout(resolve,2000));
        if(controller.signal.aborted)throw new Error();
      }
    }catch(e){
      if(id===seq.current){
        setError(controller.signal.aborted?t('Se agotó el tiempo de espera. Vuelve a intentarlo.', 'The analysis timed out. Please try again.')
          : e.name==='Error'&&e.message?e.message:t('No pudimos conectar con el servicio. Revisa tu conexión y vuelve a intentarlo.', 'Could not connect to the service. Check your connection and try again.'));
        setShowRetry(true);setJob(null);
      }
    }finally{
      clearTimeout(timeout);
      if(id===seq.current){setBusy(false);setStopping(false)}
    }
  }

  async function stop(){
    if(!token.current)return;
    const id=seq.current;
    setStopping(true);
    try{
      const response=await fetch(api+'/api/site-feasibility/jobs/'+encodeURIComponent(token.current),{method:'DELETE'});
      if(!response.ok)throw new Error();
    }catch{
      if(seq.current===id){setStopping(false);setError(t('No se pudo detener el análisis. La consulta continúa.', 'Unable to stop the analysis. Processing continues.'))}
    }
  }
  return <section className="sf-workspace" ref={root} tabIndex={-1} lang={language}>
    {screen==='progress'&&<>
      <Processing t={t} {...{job,files,stopping,stop,elapsed,example}}/>
      {error&&<p className="sf-error" role="alert">{error}</p>}
    </>}
    {screen==='form'&&<>
      {job&&!hasResult&&<div className="sf-error" role="alert"><CircleAlert size={20}/><div>
        <strong>{job.status==='cancelled'?t('Análisis cancelado', 'Analysis canceled'):t('No se pudo generar el informe', 'Unable to generate the report')}</strong>
        {job.entries.map(e=><p key={e.index}>{files[e.index]?.name||'IRM '+(e.index+1)} · {e.error||e.status}</p>)}
        <button type="button" className="sf-link" onClick={()=>run(files,project,example)}><RefreshCw size={15}/>{t('Reintentar', 'Retry')}</button>
      </div></div>}
      <Intake {...{t,project,setProject,run,example,files,showRetry}} previous={hasResult} error={jobError(error,t)}
        onBack={()=>{setEditing(false);setError('')}} retry={()=>run(files,project,example)}/>
    </>}
    {screen==='results'&&<SiteReport {...{t,language,job,files,example}} onEdit={()=>{setError('');setEditing(true)}}/>}
  </section>;
}
