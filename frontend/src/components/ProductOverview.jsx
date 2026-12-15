import React, {useState} from 'react';
import ParcelExample from './ParcelExample.jsx';
import {OBRA_METRICA_URL} from '../productLinks.js';
import '../styles/overview.css';

function Arrow() {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65"><path d="M2 10h15m-6-6 6 6-6 6"/></svg>;
}

function ParcelLookup({onLookup, onConsult, onEdit, loading, slowLookup, error}) {
  const [type, setType] = useState('n_predio');
  const [value, setValue] = useState('');
  const isKey = type === 'clave_cata';
  const label = isKey ? 'Clave catastral' : 'Número de predio';

  function submit(event) {
    event.preventDefault();
    if (!value.trim()) {
      onConsult(type);
      return;
    }
    onLookup(type, value.trim());
  }

  return (
    <form className="parcel-lookup" onSubmit={submit} aria-label="Consulta catastral">
      <div className="lookup-choices" role="group" aria-label="Buscar por">
        {[['n_predio', 'Número de predio'], ['clave_cata', 'Clave catastral']].map(([key, text]) =>
          <button key={key} type="button" disabled={loading} aria-pressed={key === type}
            onClick={() => { if (type !== key) { setType(key); setValue(''); onEdit(); } }}>
            {text}
          </button>
        )}
      </div>
      <div className="lookup-query">
        <input aria-label={label} inputMode="numeric" autoComplete="off" enterKeyHint="search"
          placeholder={isKey ? 'Ej. 1041102014' : 'Ej. 627739'} maxLength={isKey ? 10 : 25}
          value={value} disabled={loading} onChange={event => {setValue(event.target.value); onEdit();}}/>
        <button type="submit" className="po-button-primary" disabled={loading}>
          {loading ? 'Consultando…' : 'Consultar predio'}<Arrow/>
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {slowLookup && <p role="status">La consulta municipal sigue en curso. La ficha se abrirá cuando termine.</p>}
    </form>
  );
}

export default function ProductOverview({onExplore, onBlueprints, onAnalytics, ...lookup}) {
  return (
    <section className="product-overview" aria-label="Análisis predial en el Distrito Metropolitano de Quito">
      <section className="parcel-intro" aria-labelledby="lookup-title">
        <div className="lookup-workspace">
          <div className="lookup-column">
            <h1 id="lookup-title">Tu predio en Quito</h1>
            <p className="po-hero-description">Consulta los linderos y el área registrada de tu casa sin un plano. Usa tu número de predio o clave catastral.</p>
            <ParcelLookup {...lookup}/>
            <button className="map-link" type="button" onClick={onExplore}>
              <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5ZM9 3v16M15 5v16"/>
              </svg>
              Explorar el mapa
            </button>
          </div>
          <ParcelExample/>
        </div>
        <div className="expansion-note">
          <div>
            <h2>¿Cuánto espacio ocuparía una ampliación?</h2>
            <p className="po-hero-footnote">Dibuja la ampliación en tu plano. Un arquitecto independiente puede ayudarte a comparar la huella y los retiros con el Informe de Regulación Metropolitana (IRM).</p>
          </div>
          <button type="button" onClick={onBlueprints}>Estudiar la huella de mi plano<Arrow/></button>
        </div>
      </section>

      <section className="parcel-guide" aria-labelledby="guide-title">
        <div>
          <h2 id="guide-title">Guía de consulta</h2>
          <p>El análisis es preliminar. La aprobación de una ampliación corresponde al Municipio de Quito.</p>
        </div>
        <div>
          <details>
            <summary>¿Cómo ubico un terreno sin el número de predio?</summary>
            <p>En «Explorar mapa» elige una parroquia y un rango de superficie. Abre la ficha de un resultado para ver sus linderos. Guarda varios predios en «Selección» para compararlos.</p>
            <button type="button" onClick={onExplore}>Buscar por zona<Arrow/></button>
          </details>
          <details>
            <summary>¿Qué necesito para medir la huella de mi casa?</summary>
            <p>Usa un plano autorizado en PDF, DXF o DWG, o un ZIP con varios dibujos. Confirma la escala con una medida conocida. Los PDF vectoriales y los archivos CAD compatibles permiten seleccionar contornos. Un escaneo sirve como referencia visual.</p>
            <p>Pide la última revisión a tu arquitecto y verifica que coincida con la construcción actual. Tú o tu representante pueden solicitar copias del archivo municipal.</p>
            <a href="https://pam.quito.gob.ec/MDMQ_Tramites/Operativas/FrmFichaTramite?codtt=240" target="_blank" rel="noopener noreferrer">Consultar requisitos de copias documentales</a>
          </details>
          <details>
            <summary>¿Cómo comparto los resultados?</summary>
            <p>En la ficha del predio o al revisar un plano, selecciona «Crear informe de hallazgos». Añade tus observaciones y guarda el informe como PDF para compartirlo con tu arquitecto.</p>
          </details>
        </div>
      </section>

      <section className="parcel-resources" aria-label="Otras herramientas">
        <p>¿Vas a cotizar materiales para una habitación o varios ambientes? Obra Métrica permite a propietarios y contratistas calcular cantidades y presupuestos con sus propios precios.</p>
        <a href={OBRA_METRICA_URL} target="_blank" rel="noopener noreferrer">Abrir Obra Métrica<Arrow/></a>
      </section>
      <div className="parcel-roadmap">
        <button type="button" onClick={onAnalytics}>Ver la hoja de ruta de analítica predial</button>
      </div>
    </section>
  );
}
