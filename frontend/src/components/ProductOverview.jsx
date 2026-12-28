import React, {useState} from 'react';
import {OBRA_METRICA_URL} from '../productLinks.js';
import {ArrowRight, ArrowUpRight, ChevronDown, CirclePlay, DraftingCompass, FileUp, Map, MapPin, Search, BookOpen} from 'lucide-react';
import {municipalIRM} from './Navigation.jsx';
import '../styles/overview.css';

function Icon({name, className = ''}) {
  const paths = {
    pin: <><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    map: <><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Z"/><path d="M9 3v16M15 5v16"/></>,
    home: <><path d="m3 11 9-8 9 8M5 9v12h14V9M9 21v-8h6v8"/></>,
    layers: <><path d="m12 3 10 6-10 6L2 9l10-6ZM2 13l10 6 10-6M2 17l10 6 10-6"/></>,
    file: <><path d="M14 2H5v20h14V7l-5-5ZM14 2v6h5M8 12h8M8 16h8"/></>,
    ruler: <><path d="m3 16 13-13 5 5L8 21l-5-5ZM12 7l2 2M9 10l3 3M6 13l2 2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.home}</svg>;
}

function ParcelExample() {
  const [expanded, setExpanded] = useState(false);
  return <figure className="po-parcel-example" aria-labelledby="po-example-title">
    <figcaption className="po-preview-toolbar">
      <div className="po-preview-heading"><span className="po-preview-logo"><Icon name="layers"/></span><div><h2 id="po-example-title">Huella de la vivienda</h2><span>Vista interactiva · Predio ficticio</span></div></div>
      <div className="po-example-controls" role="group" aria-label="Comparar la huella en el ejemplo">
        <button type="button" aria-pressed={!expanded} onClick={() => setExpanded(false)}>Actual</button>
        <button type="button" aria-pressed={expanded} onClick={() => setExpanded(true)}>Con ampliación</button>
      </div>
    </figcaption>
    <div className="po-preview-canvas">
      <div className="po-map-label"><Icon name="pin"/><span>Ejemplo de ampliación</span></div>
      <svg className="po-parcel-drawing" viewBox="0 0 1120 520" role="img" aria-label={`Ejemplo ilustrativo, no es un mapa real. Predio de 20 por 15 metros, 300 metros cuadrados. Huella existente de 80 metros cuadrados${expanded ? ', con una ampliación propuesta de 12 metros cuadrados' : ''}.`}>
        <defs>
          <pattern id="po-city-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#dce8e3" strokeWidth=".7"/></pattern>
          <pattern id="po-extension-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0V7" stroke="#1e8368" strokeWidth="1.1"/></pattern>
          <filter id="po-house-shadow"><feDropShadow dx="0" dy="7" stdDeviation="6" floodColor="#1a4d3d" floodOpacity=".18"/></filter>
        </defs>
        <rect width="1120" height="520" fill="#edf3f0"/>
        <rect width="1120" height="520" fill="url(#po-city-grid)"/>
        <g fill="#e3ece7" stroke="#d1ded7" strokeWidth="1.5">
          <path d="M0 0h243v110H0ZM267 0h157v110H267ZM448 0h320v110H448ZM792 0h151v110H792ZM967 0h153v110H967Z"/>
          <path d="M0 142h243v242H0ZM267 142h157v242H267ZM792 142h151v242H792ZM967 142h153v242H967Z"/>
          <path d="M0 427h243v93H0ZM267 427h157v93H267ZM448 427h320v93H448ZM792 427h151v93H792ZM967 427h153v93H967Z"/>
        </g>
        <g fill="#d4e1d9" stroke="#c6d6cc" strokeWidth="1.2">
          <path d="M48 35h130v51H48ZM289 29h105v56H289ZM479 20h93v63h-93ZM623 25h104v59H623ZM824 33h83v54h-83ZM1000 25h98v60h-98Z"/>
          <path d="M48 184h135v66H48ZM64 281h116v67H64ZM290 181h105v151H290ZM819 181h93v75h-93ZM819 286h93v62h-93ZM991 183h104v70H991ZM995 286h94v65h-94Z"/>
          <path d="M59 452h121v68H59ZM292 449h102v71H292ZM491 451h88v69h-88ZM622 451h106v69H622ZM816 452h100v68H816ZM1000 450h91v70h-91Z"/>
        </g>
        <g fill="#cae3d4"><circle cx="32" cy="154" r="11"/><circle cx="202" cy="274" r="16"/><circle cx="213" cy="310" r="12"/><circle cx="781" cy="451" r="12"/><circle cx="782" cy="479" r="16"/><circle cx="938" cy="142" r="10"/><circle cx="1084" cy="379" r="13"/><circle cx="405" cy="17" r="10"/><circle cx="473" cy="361" r="11"/><circle cx="496" cy="359" r="9"/></g>
        <path d="M0 405H1120M255 0V520M780 0V520" fill="none" stroke="#cbd8d1" strokeWidth="1" strokeDasharray="8 9"/>
        <rect x="448" y="144" width="320" height="240" rx="2" fill="#e9f7ef" stroke="#248066" strokeWidth="2.5"/>
        <rect x="448" y="144" width="320" height="240" fill="url(#po-city-grid)"/>
        <path d="M480 176h256v176H480Z" stroke="#8ebdaa" strokeWidth="1.5" strokeDasharray="5 5" fill="none"/>
        <g fill="none" stroke="#6b8f7d" strokeWidth="1"><path d="M448 128H768M448 123v10M768 123v10M428 144V384M423 144h10M423 384h10"/></g>
        <g fill="#386352" fontSize="14" fontFamily="inherit" textAnchor="middle"><text x="608" y="119">20 m</text><text transform="translate(418 266) rotate(-90)">15 m</text></g>
        <g filter="url(#po-house-shadow)">
          <rect x="512" y="208" width="160" height="128" fill="#165f4b" stroke="#104e3e" strokeWidth="2"/>
          <path d="M522 218H662V326H522Z" fill="#24765d" stroke="#75a28d" strokeWidth="1"/>
          <path d="M592 218v108M522 272h70M592 256h70" fill="none" stroke="#a1c3b1" strokeWidth="2"/>
          <path d="M553 326h28M662 279v28M522 231v25" stroke="#d3ece0" strokeWidth="4"/>
        </g>
        <g className={`po-extension${expanded ? ' is-visible' : ''}`} aria-hidden={!expanded}>
          <rect x="672" y="272" width="48" height="64" fill="#b9e9c8" stroke="#238265" strokeWidth="2"/>
          <rect x="672" y="272" width="48" height="64" fill="url(#po-extension-hatch)"/>
          <path d="M696 272V227H721" stroke="#2b6d55" strokeWidth="1.5" fill="none"/>
          <rect x="711" y="203" width="75" height="35" rx="8" fill="#fff" stroke="#bdd7c9"/>
          <text x="748" y="226" textAnchor="middle" fill="#165b44" fontSize="16" fontWeight="650">+12 m²</text>
        </g>
        <g><rect x="554" y="276" width="76" height="32" rx="7" fill="#fff"/><text x="592" y="298" textAnchor="middle" fill="#184e3b" fontSize="16" fontWeight="650">80 m²</text></g>
        <g stroke="#246c51" fill="#fff" strokeWidth="2">{[[448,144],[768,144],[768,384],[448,384]].map(([x,y]) => <circle key={x+'-'+y} cx={x} cy={y} r="4"/>)}</g>
        <text x="603" y="411" textAnchor="middle" fill="#738b7e" fontSize="12" letterSpacing="3">ACCESO AL PREDIO</text>
        <g transform="translate(1054 455)" fill="none" stroke="#60816f" strokeWidth="1.5"><circle r="21" fill="#f9fcfa"/><path d="M0 13V-11m-5 5 5-7 5 7"/><text x="0" y="-30" textAnchor="middle" stroke="none" fill="#446b55" fontSize="12">N</text></g>
      </svg>
      <div className="po-map-legend"><span><i/>Terreno</span><span><i/>Huella construida</span><span><i/>Retiros ilustrativos</span></div>
    </div>
    <dl className="po-parcel-metrics" aria-live="polite">
      <div><dt>Área del predio</dt><dd>300 m²</dd></div>
      <div><dt>Huella {expanded ? 'propuesta' : 'existente'}</dt><dd>{expanded ? '92' : '80'} m²</dd></div>
      <div><dt>Terreno sin ocupar</dt><dd>{expanded ? '208' : '220'} m²</dd></div>
      <div className="po-example-caption"><Icon name="ruler"/><p>Prueba el cambio de escenario.<br/><span>Ejemplo ilustrativo, sin validación municipal.</span></p></div>
    </dl>
  </figure>;
}

function Shortcut({icon: Symbol, title, detail, onClick, tone, action}) {
  return <button className={'pa-shortcut '+tone} onClick={onClick} type="button" aria-label={title}>
    <span className="pa-tool-icon"><Symbol aria-hidden="true" size={25} strokeWidth={1.85}/></span>
    <span className="pa-tool-text"><strong>{title}</strong><span>{detail}</span></span>
    <span className="pa-tool-go">{action}<ArrowRight size={17} aria-hidden="true"/></span>
  </button>;
}

export default function ProductOverview({onExplore,onConsult,onBlueprints,onAnalytics,onTerritory,onExample,onHelp,phase}) {
  return <section className="product-overview" aria-label="Análisis predial en Quito">
    <section className="pa-hero" aria-labelledby="pa-welcome">
      <div className="pa-landscape" aria-hidden="true">
        <img alt="" src={import.meta.env.BASE_URL+'images/quito-ilustracion.webp'} width="1984" height="793" fetchpriority="high"/>
      </div>
      <div className="pa-welcome">
        <span className="pa-place"><MapPin size={17} aria-hidden="true"/>Quito, Ecuador</span>
        <h1 id="pa-welcome">¿Qué puedes construir<br/> en tu predio?</h1>
        <p>Sube tu Informe de Regulación Metropolitana (IRM) y revisa en un solo PDF los pisos que indica el Municipio, la pendiente del terreno y las obras cercanas.</p>
        <div className="pa-hero-actions">
          <button type="button" className="pa-action" onClick={onTerritory}><FileUp size={20} aria-hidden="true"/>{phase==='busy'?'Ver avance':phase==='ready'?'Volver a mi informe':'Analizar mi IRM'}</button>
          {phase==='idle'?<button type="button" className="pa-example" onClick={onExample}><CirclePlay size={20} aria-hidden="true"/>Ver ejemplo</button>:
          <button type="button" className="pa-example" onClick={onHelp}><BookOpen size={19} aria-hidden="true"/>Ver guía</button>}
        </div>
        <a className="pa-get-irm" href={municipalIRM} target="_blank" rel="noopener noreferrer">¿No tienes el IRM? <span>Consíguelo en el Municipio</span><ArrowUpRight size={15} aria-hidden="true"/></a>
      </div>
      <span className="pa-photo-note">Imagen ilustrativa</span>
    </section>
    <section className="pa-other" aria-labelledby="pa-other-heading">
      <h2 id="pa-other-heading">Otras formas de empezar</h2>
      <div className="pa-shortcuts">
        <Shortcut icon={Search} title="Consultar mi predio" onClick={onConsult} tone="green" detail="Busca por número de predio o clave catastral para ver el área y los límites." action="Abrir consulta"/>
        <Shortcut icon={Map} title="Explorar el mapa" onClick={onExplore} tone="blue" detail="Encuentra terrenos por parroquia y superficie. Guarda los que quieras comparar." action="Buscar terrenos"/>
        <Shortcut icon={DraftingCompass} title="Revisar un plano" onClick={onBlueprints} tone="ochre" detail="Mide la huella de la construcción y prueba una ampliación en PDF, DXF o DWG." action="Abrir planos"/>
      </div>
    </section>
    <section className="pa-faq" aria-labelledby="pa-faq-heading">
      <div className="pa-faq-top"><h2 id="pa-faq-heading">Preguntas frecuentes</h2><button className="pa-text-link" type="button" onClick={onHelp}><BookOpen size={18}/>Ver guía</button></div>
      <details><summary>¿Cómo consigo mi IRM?<ChevronDown size={19}/></summary>
        <p>En la <a href={municipalIRM} target="_blank" rel="noopener noreferrer">consulta municipal de Quito</a>, ingresa el número de predio, completa la verificación y guarda el informe con la opción Imprimir y luego Guardar como PDF. Revisa que puedas seleccionar el texto antes de subirlo.</p>
      </details>
      <details><summary>¿Necesito planos para analizar mi terreno?<ChevronDown size={19}/></summary>
        <p>Puedes consultar un predio sin planos o subir solo el IRM para obtener un informe preliminar. Para medir la huella de tu casa, solicita el plano vigente a tu arquitecto. Tú o tu representante pueden <a href="https://pam.quito.gob.ec/MDMQ_Tramites/Operativas/FrmFichaTramite?codtt=240" target="_blank" rel="noopener noreferrer">consultar los requisitos para obtener copias municipales</a>.</p>
      </details>
      <details><summary>¿El informe confirma que puedo construir?<ChevronDown size={19}/></summary>
        <p>El informe resume los parámetros del IRM y señala las restricciones que debes revisar. La autorización corresponde al Municipio. La pendiente, el subsuelo y las obras cercanas sirven de referencia para tu equipo técnico.</p>
      </details>
      <details><summary>¿Cómo cambia la huella al ampliar una casa?<ChevronDown size={19}/></summary>
        <div className="pa-house-example"><ParcelExample/><button type="button" onClick={onBlueprints} className="pa-text-link">Estudiar la huella de mi plano<ArrowRight size={16}/></button></div>
      </details>
      <details><summary>¿Cómo puedo estimar materiales para una remodelación?<ChevronDown size={19}/></summary>
        <p>En <a href={OBRA_METRICA_URL} target="_blank" rel="noopener noreferrer">Obra Métrica</a> puedes estimar materiales para una habitación o varios ambientes con tus precios o los de tu contratista.</p>
      </details>
      <details><summary>¿Qué funciones están en desarrollo?<ChevronDown size={19}/></summary>
        <p><button className="pa-text-link" onClick={onAnalytics} type="button">Ver la hoja de ruta de analítica predial<ArrowRight size={16}/></button></p>
      </details>
    </section>
  </section>;
}
