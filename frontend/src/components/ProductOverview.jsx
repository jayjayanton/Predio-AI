import React, {useState} from 'react';
import {OBRA_METRICA_URL} from '../productLinks.js';
import '../styles/overview.css';
import '../styles/homeowner-focus.css';
import '../styles/clarity.css';

function Arrow({diagonal = false}) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d={diagonal ? 'M6 18 18 6M6 6h12v12' : 'M4 12h15m-6-6 6 6-6 6'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ParcelExample() {
  const [expanded, setExpanded] = useState(false);
  return <figure className="po-parcel-example" aria-labelledby="po-example-title">
    <figcaption><h2 id="po-example-title">Huella en planta baja</h2><span>Predio ficticio</span></figcaption>
    <svg className="po-parcel-drawing" viewBox="0 0 400 252" role="img" aria-label={`Predio de 20 por 15 metros. Huella existente de 80 metros cuadrados${expanded ? ' con una ampliación propuesta de 12 metros cuadrados' : ''}.`}>
      <defs>
        <pattern id="parcel-example-grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0V12" fill="none" stroke="#cdd7c4" strokeWidth=".65"/></pattern>
        <pattern id="parcel-example-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(36)"><path d="M0 0V6" stroke="#9b602e" strokeWidth="1.5"/></pattern>
      </defs>
      <rect width="400" height="252" fill="#ecf0e5"/>
      <g stroke="#c9d1c0" fill="#e4e9dc"><path d="M0 0H66V27H0ZM0 37H66V216H0ZM337 0H400V91H337ZM337 96H400V216H337Z"/><path d="M0 232H400V252H0Z" fill="#d8ded2"/></g>
      <rect x="80" y="36" width="240" height="180" fill="#f4f5e9" stroke="#41664b" strokeWidth="2.3"/>
      <rect x="80" y="36" width="240" height="180" fill="url(#parcel-example-grid)"/>
      <g fill="none" stroke="#526b57" strokeWidth="1"><path d="M80 21H320M80 17V26M320 17V26M64 36V216M60 36H69M60 216H69"/></g>
      <g fill="#36513d" fontSize="11" textAnchor="middle"><text x="200" y="17">20 m</text><text transform="translate(58 126) rotate(-90)">15 m</text></g>
      <rect x="128" y="90" width="120" height="96" fill="#a8c5a7" stroke="#345c46" strokeWidth="2"/>
      <path d="M133 95H243V181H133Z" fill="none" stroke="#7f9f83" strokeWidth=".8"/>
      <text x="188" y="143" textAnchor="middle" fill="#203e2f" fontSize="16" fontWeight="600">80 m²</text>
      {expanded && <g><rect x="248" y="138" width="36" height="48" fill="#f4d8ae" stroke="#94592e" strokeWidth="2"/><rect x="248" y="138" width="36" height="48" fill="url(#parcel-example-hatch)"/><path d="M266 138V113H282" stroke="#94592e" strokeWidth="1.2" fill="none"/><text x="285" y="116" fontSize="12" fontWeight="600" fill="#794724">12 m²</text></g>}
      <g stroke="#57705a" fill="#f5f7ec" strokeWidth="1.5">{[[80,36],[320,36],[320,216],[80,216]].map(([x,y]) => <circle key={x+'-'+y} cx={x} cy={y} r="2.6"/>)}</g>
      <text x="200" y="245" textAnchor="middle" fill="#536453" fontSize="9" letterSpacing="2">CALLE</text>
    </svg>
    <div className="po-example-controls" role="group" aria-label="Comparar la huella en el ejemplo">
      <button type="button" aria-pressed={!expanded} onClick={() => setExpanded(false)}>Actual</button>
      <button type="button" aria-pressed={expanded} onClick={() => setExpanded(true)}>Con ampliación</button>
    </div>
    <dl className="po-parcel-metrics" aria-live="polite">
      <div><dt>Área del predio</dt><dd>300 m²</dd></div>
      <div><dt>Huella {expanded ? 'propuesta' : 'existente'}</dt><dd>{expanded ? '92' : '80'} m²</dd></div>
    </dl>
  </figure>;
}

export default function ProductOverview({onExplore, onConsult, onBlueprints, onAnalytics}) {
  return <section className="product-overview po-simplified" aria-label="Análisis predial en el Distrito Metropolitano de Quito">
    <section className="po-hero" aria-labelledby="po-hero-title">
      <div className="po-hero-copy">
        <p className="po-eyebrow">DISTRITO METROPOLITANO DE QUITO</p>
        <h1 id="po-hero-title">Conoce tu predio.<br/><em>Evalúa una ampliación.</em></h1>
        <p className="po-hero-description">¿Tienes una casa o un terreno en Quito? Con tu número de predio o clave catastral puedes ver cuánto mide el terreno y dónde están sus límites. Puedes empezar aunque todavía no tengas planos.</p>
        <div className="po-hero-actions">
          <button type="button" className="po-button po-button-primary" onClick={onConsult}>Consultar mi predio <Arrow/></button>
          <button type="button" className="po-button po-button-secondary" onClick={onExplore}>Explorar el mapa <Arrow/></button>
        </div>
        <p className="po-hero-footnote">Si eres arquitecto independiente o trabajas en un estudio pequeño, usa la ficha para revisar una posible ampliación con el propietario.</p>
      </div>
      <ParcelExample/>
    </section>

    <section className="po-workflow" aria-labelledby="po-workflow-title">
      <div className="po-section-heading"><h2 id="po-workflow-title">¿Cuánto espacio ocuparía tu proyecto?</h2></div>
      <ol className="po-steps po-home-steps">
        <li><span className="po-step-number" aria-hidden="true">01</span><h3>Identifica el terreno</h3><p>Revisa los linderos en el mapa, las áreas registradas y las diferencias entre las fuentes municipales.</p></li>
        <li><span className="po-step-number" aria-hidden="true">02</span><h3>Mide la huella de tu casa</h3><p>La huella es la superficie del terreno que ocupa la construcción en planta baja. Si tienes un plano, confirma su escala y dibuja el contorno de la ampliación.</p></li>
        <li><span className="po-step-number" aria-hidden="true">03</span><h3>Revisa la propuesta con el IRM</h3><p>El Informe de Regulación Metropolitana (IRM) indica qué parte del terreno puedes ocupar y qué distancia debes dejar hasta los linderos. Revisa esos datos con tu arquitecto al ubicar la ampliación.</p></li>
      </ol>
      <button type="button" className="po-pilot-link" onClick={onBlueprints}>Estudiar la huella de mi plano <Arrow/></button>
      <p className="po-workflow-note">Después de consultar tu predio o revisar un plano, elige «Crear informe de hallazgos» para añadir tus observaciones y guardar un PDF. La revisión es preliminar. La aprobación de la ampliación corresponde al Municipio de Quito.</p>
    </section>

    <section className="po-plan-request" aria-labelledby="po-plan-request-title">
      <div><h2 id="po-plan-request-title">Documentos para el estudio</h2><p>Con el número de predio puedes consultar la ficha municipal. Para estudiar una ampliación, reúne la planta baja, una medida conocida y el IRM del mismo predio.</p></div>
      <details className="po-request-details"><summary>¿Cómo consigo o preparo mis planos?</summary>
        <div><p>Consulta los archivos de la propiedad o pide la última revisión a su arquitecto. Para solicitar copias municipales, tú o tu representante pueden revisar qué documentos conserva el archivo.</p>
          <a className="po-request-link" href="https://pam.quito.gob.ec/MDMQ_Tramites/Operativas/FrmFichaTramite?codtt=240" target="_blank" rel="noopener noreferrer">Consultar requisitos oficiales de copias documentales ↗</a>
          <p>Usa un PDF, DXF o DWG autorizado, o un ZIP para varios dibujos. Los PDF con trazos vectoriales y la geometría CAD compatible permiten seleccionar contornos. Un escaneo puede requerir un archivo vectorial alternativo.</p>
          <p>Verifica que el plano coincida con la construcción actual, sobre todo si hubo ampliaciones posteriores.</p>
        </div>
      </details>
    </section>

    <section className="po-companion" aria-labelledby="po-companion-title">
      <div><h2 id="po-companion-title">¿Vas a cotizar acabados por ambiente?</h2><p>Con Obra Métrica puedes cotizar el piso de una habitación con tus propios precios. Los contratistas y equipos de presupuestos de constructoras también pueden medir varios ambientes y calcular las cantidades de materiales para la obra.</p></div>
      <a className="po-button po-button-secondary" href={OBRA_METRICA_URL} target="_blank" rel="noopener noreferrer">Abrir Obra Métrica <Arrow diagonal/></a>
    </section>
    <button type="button" className="po-pilot-link" onClick={onAnalytics}>Ver la hoja de ruta de analítica predial <Arrow/></button>
  </section>;
}
