import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, ArrowUpRight, BookOpen, Bookmark, ChevronDown, CircleHelp, DraftingCompass, FileSearch, Home, Layers, Map, Menu, Search, X} from 'lucide-react';

const pages = [
  ['home', 'Inicio', Home], ['territory', 'Analizar IRM', FileSearch],
  ['property', 'Mi predio', Search], ['explore', 'Explorar mapa', Map], ['blueprints', 'Planos', DraftingCompass],
];

export const municipalIRM = 'https://pam.quito.gob.ec/mdmq_web_irm/irm/buscarPredio.jsf';

export function Navigation({page, navigate, count, openGuide, phase}) {
  const [expanded,setExpanded]=useState(false);
  const trigger=useRef(null);
  const bar=useRef(null);
  useEffect(()=>setExpanded(false),[page]);
  useEffect(()=>{
    if(!expanded)return;
    const outside=e=>{if(!bar.current?.contains(e.target))setExpanded(false)};
    const escape=e=>{if(e.key==='Escape'){setExpanded(false);trigger.current?.focus()}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
    };
  },[expanded]);
  function go(key){
    setExpanded(false);
    if(page===key) {
      window.scrollTo({top:0,behavior:'auto'});
      document.getElementById('main-content')?.focus({preventScroll:true});
    } else navigate(key);
  }
  return <header ref={bar} className="pa-header">
    <div className="pa-bar">
      <button type="button" className="pa-brand" aria-label="PredioAI · Inicio" onClick={()=>go('home')}>
        <Layers size={33} strokeWidth={2.15} aria-hidden="true"/><span>Predio<b>AI</b></span>
      </button>
      <button type="button" className="pa-menu-toggle" aria-expanded={expanded} aria-label={expanded?'Cerrar menú':'Abrir menú'} aria-controls="pa-nav" ref={trigger} onClick={()=>setExpanded(!expanded)}>
        {expanded?<X size={23}/>:<Menu size={23}/>}
      </button>
      <nav className={'pa-nav'+(expanded?' is-open':'')} id="pa-nav" aria-label="Navegación principal">
        {pages.map(([key,label,Icon])=><button type="button" key={key} aria-current={page===key?'page':undefined} onClick={()=>go(key)}>
          <Icon size={18} aria-hidden="true"/>{label}
          {key==='territory'&&phase!=='idle'&&<i className={'pa-job '+phase} role="img" aria-label={phase==='busy'?'Análisis en curso':'Informe disponible'}/>}
        </button>)}
      </nav>
      <div className="pa-utilities">
        <button type="button" className="pa-saved" aria-label={'Predios guardados ('+count+')'} aria-current={page==='selection'?'page':undefined} onClick={()=>go('selection')}>
          <Bookmark size={18} aria-hidden="true"/><span>Guardados</span>{count>0&&<b>{count}</b>}
        </button>
        <button type="button" className="pa-help" aria-label="Cómo funciona" aria-haspopup="dialog" onClick={()=>{setExpanded(false);openGuide()}}>
          <CircleHelp size={18} aria-hidden="true"/><span>Cómo funciona</span>
        </button>
      </div>
    </div>
  </header>
}

const help = {
  territory: {
    heading:'Analizar un IRM', action:'Ir al análisis de IRM',
    steps:[
      ['Consigue el PDF municipal',<>Busca el número de predio en el <a href={municipalIRM} target="_blank" rel="noopener noreferrer">portal IRM de Quito <ArrowUpRight size={14}/></a>. Completa la verificación y guarda el Informe de Regulación Metropolitana como PDF con texto seleccionable.</>],
      ['Elige el proyecto y sube el IRM','Selecciona el tipo de proyecto antes de elegir los archivos. El análisis empieza automáticamente. Puedes cargar hasta 5 PDF de 15 MB cada uno y 30 MB en total. No necesitas planos.'],
      ['Revisa el predio y descarga tu informe','Comprueba el número, los pisos básicos y las restricciones. Explora los mapas y proyectos cercanos. Descarga el PDF individual o el informe conjunto antes de cerrar la pestaña.']
    ],
    more:[
      ['¿Qué muestra el análisis?', 'PredioAI lee los campos del IRM, busca el límite catastral y consulta las capas disponibles de elevación, pendiente, geología, amenazas y accesos. Las fechas, la resolución y las fuentes aparecen junto a los resultados.'],
      ['¿Cómo interpreto los pisos y el COS?', 'El IRM distingue los pisos básicos y la edificabilidad máxima. Si el máximo figura como N/A, no sumes pisos adicionales. El coeficiente de ocupación del suelo (COS) permite estimar la superficie en planta baja y en total, antes de retiros y afectaciones. Confirma los datos con el Municipio antes de diseñar.'],
      ['¿Cómo se comparan las obras cercanas?', 'Atlas Quito busca registros en radios acumulados de 500 m, 2 km y 5 km. Puede haber varias unidades o etapas de un proyecto. Compara la altura publicada, la fecha y el avance de obra. Los edificios vecinos no otorgan derechos de construcción a tu terreno.'],
      ['¿Puedo estimar cuántos subsuelos construir?', 'La cartografía y los sondeos cercanos ayudan a identificar qué investigar. La profundidad de excavación requiere estudios del propio terreno. La falta de datos no confirma que sea seguro excavar.'],
      ['¿Qué pasa si falla un archivo?', 'Revisa que sea el IRM de Quito con texto seleccionable. Una foto o un PDF escaneado puede fallar. Si hay archivos repetidos, se analiza el primero de cada predio. Puedes descargar los informes que sí terminaron.'],
      ['¿Se guardan mis documentos?', 'El análisis envía los PDF al servidor. Los resultados son temporales y pueden perderse al recargar o reiniciar el servicio. Descárgalos antes de salir. Guardados conserva la selección de predios en el navegador, sin los PDF.']
    ]
  },
  property: {
    heading:'Consultar un predio',action:'Ir a Mi predio',
    steps:[
      ['Elige el identificador','En Mi predio, usa el número de predio o la clave catastral. Conserva los ceros iniciales de la clave.'],
      ['Ubica el terreno','Pulsa Buscar predio y confirma el número, la parroquia y el área. Puedes cambiar entre calles y satélite para orientarte.'],
      ['Elige tu siguiente paso','Guarda la ficha, abre la evaluación urbanística para revisar el IRM o vincula un plano. Para obtener el PDF territorial usa Analizar IRM.']
    ],
    more:[['¿Qué significa propiedad horizontal?', 'El polígono puede representar el lote matriz. Revisa el área atribuida a tu unidad por separado. El avalúo catastral tampoco indica un precio de venta.']]
  },
  explore: {
    heading:'Explorar por zona',action:'Abrir el mapa',
    steps:[
      ['Define la búsqueda','Selecciona una o varias parroquias y el rango de superficie en metros cuadrados. Puedes añadir filtros de frente, régimen de propiedad y construcción.'],
      ['Revisa las coincidencias','Pulsa «Buscar predios». Selecciona un polígono o un resultado y pulsa «Abrir ficha». La presencia de un predio en el catastro no indica que esté en venta.'],
      ['Compara tus opciones','Guarda los predios que te interesan. En Guardados podrás comparar hasta cuatro fichas a la vez.']
    ],
    more:[['¿Qué es el PUGS?', 'El Plan de Uso y Gestión del Suelo permite consultar la zonificación. La revisión opcional se aplica a la página de resultados seleccionada. Confirma cada caso con el IRM y el Municipio.']]
  },
  blueprints: {
    heading:'Revisar planos',action:'Abrir Planos',
    steps:[
      ['Prepara el dibujo','Elige el tipo de inmueble y la intervención. Adjunta un PDF, DXF o DWG de hasta 15 MB, o un ZIP de hasta 30 MB. También puedes usar el plano de ejemplo.'],
      ['Confirma la escala','Inspecciona el plano, elige las unidades y comprueba una longitud conocida. Selecciona un contorno cerrado para medir la huella de la construcción.'],
      ['Contrasta tu propuesta','Vincula el predio y revisa el IRM para comparar ocupación y retiros. Crea un informe de hallazgos para añadir tus observaciones y guardarlo como PDF.']
    ],
    more:[['¿Por qué no puedo medir mi PDF?', 'Un escaneo solo contiene una imagen. Para seleccionar líneas necesitas un PDF vectorial o un dibujo CAD con geometría compatible. Pide el original a quien preparó el plano.']]
  },
  selection: {
    heading:'Predios guardados',action:'Abrir Guardados',
    steps:[
      ['Guarda o importa identificadores','Desde Mi predio o el mapa puedes guardar una ficha. También puedes importar una lista en Guardados.'],
      ['Completa los datos','Si faltan áreas u otros datos, solicita la consulta municipal. La selección se guarda en este navegador, con un máximo de 100 predios.'],
      ['Compara y exporta','Elige hasta cuatro predios para compararlos o exporta la lista en CSV. Para generar informes territoriales en PDF, sube los IRM en Analizar IRM.']
    ],more:[]
  },
};

export function UserGuide({initialTopic,onClose,onGo,standalone=false}){
  const [key,setKey]=useState(help[initialTopic]?initialTopic:'territory');
  const dialog=useRef(null);
  const details=help[key];
  useEffect(()=>{
    const el=dialog.current;
    if(!el||standalone)return;
    const previous=document.activeElement;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    if(el.showModal)el.showModal();else el.setAttribute('open','');
    return ()=>{el.close?.();document.body.style.overflow=oldOverflow;previous?.focus({preventScroll:true})};
  },[standalone]);
  const titleId=standalone?'guide-heading':'guide-dialog-heading';
  const body=<div className="pa-guide">
    <div className="pa-guide-top"><BookOpen size={23} aria-hidden="true"/><h2 id={titleId}>Cómo funciona PredioAI</h2>
      {!standalone&&<button className="pa-x" aria-label="Cerrar guía" type="button" onClick={onClose}><X size={21}/></button>}
    </div>
    <div className="pa-guide-body">
      <label>¿Qué quieres hacer?
        <select value={key} onChange={event=>setKey(event.target.value)}>
          {Object.entries(help).map(([id,topic])=><option value={id} key={id}>{topic.heading}</option>)}
        </select>
      </label>
      <ol>{details.steps.map(([title,description])=><li key={title}><strong>{title}</strong><p>{description}</p></li>)}</ol>
      {details.more.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={16} aria-hidden="true"/></summary><p>{a}</p></details>)}
      {key==='territory'&&<p className="pa-method">El estudio es preliminar. Los permisos y las condiciones de obra requieren verificación municipal y técnica. <a href="https://github.com/jayjayanton/Predio-AI/blob/main/docs/SITE_FEASIBILITY.md" target="_blank" rel="noopener noreferrer">Metodología y fuentes <ArrowUpRight size={14}/></a></p>}
    </div>
    <div className="pa-guide-end"><button type="button" className="pa-action" onClick={()=>onGo(key)}>{details.action}<ArrowRight size={18}/></button></div>
  </div>;
  return standalone?<section className="pa-guide-page">{body}</section>:<dialog className="pa-dialog" ref={dialog} aria-labelledby={titleId} onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===dialog.current)onClose()}}>{body}</dialog>;
}
