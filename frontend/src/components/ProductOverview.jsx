import React, {useState} from 'react';
import {OBRA_METRICA_URL} from '../productLinks.js';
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
      <div className="po-preview-heading"><span className="po-preview-logo"><Icon name="layers"/></span><div><h2 id="po-example-title">Tu propiedad, en perspectiva</h2><span>Vista interactiva · Predio ficticio</span></div></div>
      <div className="po-example-controls" role="group" aria-label="Comparar la huella en el ejemplo">
        <button type="button" aria-pressed={!expanded} onClick={() => setExpanded(false)}>Actual</button>
        <button type="button" aria-pressed={expanded} onClick={() => setExpanded(true)}>Con ampliación</button>
      </div>
    </figcaption>
    <div className="po-preview-canvas">
      <div className="po-map-label"><Icon name="pin"/><span>Un terreno. Más posibilidades.</span></div>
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
      <aside className="po-preview-card" aria-label="Información del escenario ilustrativo">
        <div className="po-preview-card-icon"><Icon name="home"/></div>
        <span className="po-small-label">ESCENARIO DE EJEMPLO</span>
        <h3>Espacio para<br/>tu próxima idea.</h3>
        <p>Compara la huella actual con una posible ampliación.</p>
        <div className="po-scenario-status"><Icon name="layers"/><span>{expanded ? 'Propuesta de ampliación' : 'Construcción existente'}</span></div>
      </aside>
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

export default function ProductOverview({onExplore, onConsult, onBlueprints, onAnalytics, onTerritory}) {
  return <section className="product-overview" aria-label="Análisis predial en el Distrito Metropolitano de Quito">
    <section className="po-hero" aria-labelledby="po-hero-title">
      <div className="po-hero-copy">
        <p className="po-eyebrow"><Icon name="pin"/> TU PROPIEDAD EN QUITO, MÁS CLARA</p>
        <h1 id="po-hero-title">Conoce tu predio.<br/><em>Imagina lo que sigue.</em></h1>
        <p className="po-hero-description">Entiende tu casa o terreno antes de dar el siguiente paso. Consulta con tu número de predio o clave catastral, explora sus límites y evalúa una ampliación. Puedes empezar aunque no tengas planos.</p>
        <div className="po-hero-actions">
          <button type="button" className="po-button po-button-secondary" onClick={onTerritory}>Análisis territorial →</button>
          <button type="button" className="po-button po-button-primary" onClick={onConsult}>Consultar mi predio</button>
          <button type="button" className="po-button po-button-secondary" onClick={onExplore}><Icon name="map"/>Explorar el mapa</button>
        </div>
        <p className="po-hero-footnote">Para propietarios y para el arquitecto independiente o estudio pequeño en Quito.</p>
      </div>
      <div className="po-preview-wrap"><ParcelExample/></div>
    </section>

    <section className="po-capabilities" aria-label="Qué puedes hacer con PredioAI">
      <div><Icon name="map"/><span>Tu terreno, en el mapa</span></div>
      <div><Icon name="layers"/><span>Catastro y contexto municipal</span></div>
      <div><Icon name="ruler"/><span>Planos y ampliaciones</span></div>
      <div><Icon name="file"/><span>Informes con tus hallazgos</span></div>
    </section>

    <section className="po-workflow" aria-labelledby="po-workflow-title">
      <div className="po-section-heading"><p className="po-section-kicker">DE LA DUDA A UNA MEJOR DECISIÓN</p><h2 id="po-workflow-title">Una mirada completa.<br/><span>Un siguiente paso más claro.</span></h2><p>Conecta lo que ves en el terreno con lo que dicen los documentos.</p></div>
      <div className="po-steps">
        <article><div className="po-step-visual po-step-map" aria-hidden="true"><div className="po-mini-map"><span/><span/><span className="po-active-lot"><Icon name="pin"/></span><span/><span/><span/></div></div><h3>Encuentra tu punto de partida</h3><p>Consulta el predio, revisa sus linderos y compara las áreas de las fuentes municipales. Guarda los terrenos que quieres volver a revisar.</p><button type="button" className="po-text-button" onClick={onConsult}>Consultar mi propiedad</button></article>
        <article><div className="po-step-visual po-step-plan" aria-hidden="true"><div className="po-mini-plan"><span/><span/><span/><span className="po-plan-extension"/><b>m²</b></div></div><h3>Dale espacio a tu proyecto</h3><p>Confirma la escala de tu plano y mide la huella: el área que ocupa tu construcción en planta baja. Dibuja una ampliación y revisa sus límites.</p><button type="button" className="po-text-button" onClick={onBlueprints}>Estudiar la huella de mi plano</button></article>
        <article><div className="po-step-visual po-step-report" aria-hidden="true"><div className="po-mini-report"><Icon name="file"/><i/><i/><i/><span><Icon name="check"/>Hallazgos</span></div></div><h3>Lleva claridad a la conversación</h3><p>Contrasta la propuesta con el IRM revisado y crea un informe de hallazgos con tus observaciones para conversar con tu arquitecto.</p><button type="button" className="po-text-button" onClick={onBlueprints}>Preparar mi estudio</button></article>
      </div>
    </section>

    <section className="po-insight" aria-labelledby="po-insight-title">
      <div className="po-insight-copy"><p className="po-section-kicker">ANTES DE AMPLIAR, ENTIENDE TU TERRENO</p><h2 id="po-insight-title">Tu idea merece<br/>una base clara.</h2><p>¿Cuánto espacio ocuparía tu proyecto? Reúne el catastro, la huella de tu casa y las condiciones del IRM para evaluar la propuesta con tu arquitecto.</p><button type="button" className="po-button po-button-light" onClick={onBlueprints}>Revisar una posible ampliación</button><p className="po-workflow-note">La revisión es preliminar. La aprobación de una ampliación corresponde al Municipio de Quito.</p></div>
      <div className="po-insight-evidence"><div className="po-evidence-item"><span><Icon name="map"/></span><div><h3>El terreno que tienes</h3><p>Linderos, áreas registradas y contexto de la propiedad.</p></div></div><div className="po-evidence-item"><span><Icon name="home"/></span><div><h3>La huella que propones</h3><p>Un contorno medido, con una escala que puedes revisar.</p></div></div><div className="po-evidence-item"><span><Icon name="file"/></span><div><h3>Las condiciones que importan</h3><p>Ocupación y retiros contrastados con el IRM del predio.</p></div></div><div className="po-evidence-note"><Icon name="check"/><span>Fuentes y observaciones junto a cada decisión.</span></div></div>
    </section>

    <section className="po-plan-request" aria-labelledby="po-plan-request-title">
      <div><p className="po-section-kicker">EMPIEZA CON LO QUE TIENES</p><h2 id="po-plan-request-title">No necesitas tener<br/>todas las respuestas.</h2><p>Para consultar, empieza con tu número de predio. Para estudiar una ampliación, reúne la planta baja, una medida conocida y el IRM de esa propiedad.</p></div>
      <div className="po-faqs"><details className="po-request-details"><summary>¿Puedo empezar sin un plano?<Icon name="plus"/></summary><div><p>Sí. Consulta la información municipal con tu número de predio o clave catastral, o explora el mapa para ubicar el terreno. Los planos hacen falta cuando quieras medir la huella o estudiar una ampliación.</p></div></details>
        <details className="po-request-details"><summary>¿Cómo consigo o preparo mis planos?<Icon name="plus"/></summary><div><p>Consulta los archivos de la propiedad o pide la última revisión a su arquitecto. Tú o tu representante pueden revisar qué documentos conserva el archivo municipal.</p><a className="po-request-link" href="https://pam.quito.gob.ec/MDMQ_Tramites/Operativas/FrmFichaTramite?codtt=240" target="_blank" rel="noopener noreferrer">Consultar requisitos oficiales de copias documentales</a><p>Usa un PDF, DXF o DWG autorizado, o un ZIP para varios dibujos. Los PDF vectoriales y la geometría CAD compatible permiten seleccionar contornos. Un escaneo puede requerir un archivo vectorial alternativo.</p><p>Verifica que el plano coincida con la construcción actual, especialmente si hubo ampliaciones posteriores.</p></div></details>
        <details className="po-request-details"><summary>¿Puedo compartir los resultados?<Icon name="plus"/></summary><div><p>Después de consultar tu predio o revisar un plano, elige «Crear informe de hallazgos» para añadir tus observaciones y guardar un PDF. El informe conserva la diferencia entre los datos consultados y las conclusiones de una revisión preliminar.</p></div></details>
      </div>
    </section>

    <section className="po-companion" aria-labelledby="po-companion-title"><div className="po-companion-mark" aria-hidden="true"><Icon name="ruler"/></div><div><p className="po-section-kicker">DEL PREDIO A LOS MATERIALES</p><h2 id="po-companion-title">¿Tu siguiente paso es cotizar?</h2><p>Con Obra Métrica puedes estimar materiales para una habitación o varios ambientes. Una herramienta para propietarios, contratistas y equipos de presupuestos, con tus propios precios.</p></div><a className="po-button po-button-secondary" href={OBRA_METRICA_URL} target="_blank" rel="noopener noreferrer">Abrir Obra Métrica</a></section>

    <section className="po-final-cta" aria-labelledby="po-final-title"><span className="po-final-symbol" aria-hidden="true"><Icon name="home"/></span><h2 id="po-final-title">Tu predio tiene una historia.<br/><span>Conoce sus posibilidades.</span></h2><button type="button" className="po-button po-button-primary" onClick={onConsult}>Consultar mi predio</button><button type="button" className="po-roadmap-link" onClick={onAnalytics}>Ver la hoja de ruta de analítica predial</button></section>
  </section>;
}
