import React, {useEffect, useMemo, useRef, useState} from 'react';
import {GeoJSON, MapContainer, Marker, Polyline, ScaleControl, TileLayer, Tooltip, useMap, useMapEvents} from 'react-leaflet';
import L from 'leaflet';
import {parcelBounds, parcelEdges} from '../footprintPlanning.js';
import {parseCoordinateInput} from '../locationAnalysis.js';
import {setbackEdgeLabel, setbackMeasure, setbackStatusLabel} from './SetbackFeedback.jsx';
import './FootprintMap.css';

const ANCHOR_ICON = L.divIcon({className: 'footprint-map-anchor', html: '<span aria-hidden="true">✣</span>', iconSize: [32, 32], iconAnchor: [16, 16]});
const ROLE_STYLE = {
  existing: {color: '#1d6257', weight: 2.5, fillColor: '#3f8c79', fillOpacity: 0.42},
  extension: {color: '#b56a21', weight: 2.5, fillColor: '#e6ab64', fillOpacity: 0.48, dashArray: '6 4'},
  furniture: {color: '#5d6c8a', weight: 1.2, fillColor: '#7c89a2', fillOpacity: 0.18},
};
const STATUS_STYLE = {
  conflict: {color: '#af3441', fillColor: '#dc6a74', fillOpacity: 0.5, weight: 3},
  at_limit: {color: '#97651b', fillColor: '#ecc265', fillOpacity: 0.45, weight: 3},
  within_reviewed_limits: {color: '#287152', fillColor: '#7dbd93', fillOpacity: 0.4},
};
const EMPTY_CHECKS = Object.freeze([]);

function featureCheck(feature, checks) {
  const {id, role, label, setback_status: status} = feature.properties || {};
  if (role === 'furniture') return null;
  return checks.find(check => check.id === id && check.role === role) || {id, role, label, status: status || 'pending'};
}

export function footprintFeatureStyle(feature, checks = EMPTY_CHECKS) {
  const role = feature?.properties?.role;
  const check = featureCheck(feature, checks);
  return {...(ROLE_STYLE[role] || ROLE_STYLE.extension), ...(check ? STATUS_STYLE[check.status] : null)};
}

function ShapeTooltip({feature, check}) {
  const label = feature.properties?.label || (feature.properties?.role === 'existing' ? 'Huella existente' : feature.properties?.role === 'furniture' ? 'Referencia' : 'Ampliación');
  const edge = (check?.setback_edges || []).filter(item => typeof item.actual_m === 'number' && typeof item.required_m === 'number' && item.status !== 'pending')
    .sort((a, b) => a.actual_m - a.required_m - (b.actual_m - b.required_m))[0];
  return <Tooltip sticky className="footprint-shape-tooltip"><strong>{label}</strong><span>{check ? setbackStatusLabel(check) : feature.properties?.role === 'furniture' ? 'Referencia sin incidencia en la ocupación' : 'Retiros pendientes de revisión'}</span>
    {edge && <small>{setbackEdgeLabel(edge)}: {setbackMeasure(edge.actual_m)} m · mínimo {setbackMeasure(edge.required_m)} m</small>}
  </Tooltip>;
}

function MapBehavior({geometry, placement, placeOnClick, onPlacementChange, frame}) {
  const map = useMap();
  const bounds = useMemo(() => parcelBounds(geometry), [geometry]);
  useMapEvents({click(event) {
    if (placeOnClick) onPlacementChange({latitude: String(event.latlng.lat), longitude: String(event.latlng.lng), confirmed: false});
  }});
  useEffect(() => {
    if (bounds) map.fitBounds([[bounds[1], bounds[0]], [bounds[3], bounds[2]]], {padding: [35, 35], maxZoom: 20, animate: false});
  }, [map, bounds, frame]);
  useEffect(() => {
    const container = map.getContainer();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => map.invalidateSize({pan: false})) : null;
    observer?.observe(container);
    map.invalidateSize({pan: false});
    return () => observer?.disconnect();
  }, [map]);
  const lat = parseCoordinateInput(placement?.latitude), lon = parseCoordinateInput(placement?.longitude);
  if (lat === null || lon === null || Math.abs(lat) >= 85 || Math.abs(lon) > 180) return null;
  return <Marker position={[lat, lon]} icon={ANCHOR_ICON} draggable title="Mover el origen de la huella" alt="Origen de la huella propuesta"
    eventHandlers={{dragend(event) {
      const position = event.target.getLatLng();
      onPlacementChange({latitude: String(position.lat), longitude: String(position.lng), confirmed: false});
    }}}><Tooltip direction="top" offset={[0, -16]}>Arrastra para ubicar la huella</Tooltip></Marker>;
}

export default function FootprintMap({geometry, placement, placed, onPlacementChange, edgesVisible = false, selectedEdge, onSelectEdge, edgeKinds = {}, edgeLimits = {}, shapeChecks = EMPTY_CHECKS, envelope = null, placing = false, limitsActive = false}) {
  const bounds = useMemo(() => parcelBounds(geometry), [geometry]);
  const edges = useMemo(() => parcelEdges(geometry), [geometry]);
  const [placeOnClick, setPlaceOnClick] = useState(false);
  const [satellite, setSatellite] = useState(true);
  const [frame, setFrame] = useState(0);
  const mapId = useRef(`footprint-map-${Math.random().toString(36).slice(2)}`);
  const visible = useMemo(() => ({type: 'FeatureCollection', features: (placed?.features || []).filter(feature => feature.properties?.role !== 'combined')}), [placed]);
  const visibleChecks = visible.features.map(feature => featureCheck(feature, shapeChecks)).filter(Boolean);
  const hasReviewed = visibleChecks.some(check => ['conflict', 'at_limit', 'within_reviewed_limits'].includes(check.status));
  const hasEnvelope = envelope?.status === 'ready' && ['Polygon', 'MultiPolygon'].includes(envelope.geometry?.type);
  const noEnvelopeArea = envelope?.status === 'empty';
  const reviewedLimit = hasEnvelope || noEnvelopeArea;
  if (!bounds) return null;
  return <div className="footprint-map-shell">
    <div className="footprint-map-tools">
      <div><button type="button" className={placeOnClick ? 'is-active' : ''} aria-pressed={placeOnClick} onClick={() => setPlaceOnClick(value => !value)}>Colocar con un clic</button>
        <button type="button" onClick={() => setFrame(value => value + 1)}>Encuadrar predio</button></div>
      <button type="button" aria-pressed={satellite} className={satellite ? 'is-active' : ''} onClick={() => setSatellite(value => !value)}>{satellite ? 'Ver calles' : 'Ver satélite'}</button>
    </div>
    <div className={`footprint-map-guidance${reviewedLimit ? ' has-limits' : ''}`}><span>{edgesVisible ? 'Toca un lado del predio para identificarlo.' : placement?.confirmed ? 'Ubicación revisada por ti' : 'Posición inicial · arrastra la cruz y ajusta el giro'}</span><small>Mapa base de Esri</small></div>
    <div className="footprint-map-frame" id={mapId.current}>
      <MapContainer center={[(bounds[1] + bounds[3]) / 2, (bounds[0] + bounds[2]) / 2]} zoom={18} maxZoom={22} minZoom={3}
        scrollWheelZoom={false} className="footprint-leaflet-map" aria-label="Implantación propuesta de la huella sobre el predio">
        <TileLayer key={satellite ? 'satellite' : 'streets'}
          url={satellite ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'}
          attribution="Tiles &copy; Esri and contributors" maxNativeZoom={19} maxZoom={22}/>
        <GeoJSON key={JSON.stringify(geometry)} data={geometry} style={{color: '#405b80', weight: 3, fillColor: reviewedLimit ? '#de8f83' : '#e6edf7', fillOpacity: reviewedLimit ? 0.32 : satellite ? 0.1 : 0.28}} interactive={false}/>
        {hasEnvelope && <GeoJSON key={`envelope:${JSON.stringify(envelope.geometry)}`} data={envelope.geometry}
          style={{color: '#1c765d', weight: 2.5, dashArray: '7 5', fillColor: '#a1d1b2', fillOpacity: 0.48}} interactive={false}/>}
        {visible.features.map(feature => <GeoJSON key={JSON.stringify(feature)} data={feature} style={() => footprintFeatureStyle(feature, shapeChecks)} bubblingMouseEvents>
          <ShapeTooltip feature={feature} check={featureCheck(feature, shapeChecks)}/>
        </GeoJSON>)}
        {edgesVisible && edges.map(edge => <Polyline key={edge.id} positions={edge.positions} bubblingMouseEvents={false}
          pathOptions={{color: selectedEdge === edge.id ? '#b56a21' : edgeKinds[edge.id] ? '#405b80' : '#99a5b4', weight: selectedEdge === edge.id ? 8 : 5, opacity: 0.9}}
          eventHandlers={{click(event) {L.DomEvent.stopPropagation(event.originalEvent); onSelectEdge?.(edge.id);}}}>
          <Tooltip sticky>{edge.label} · {{front: 'frontal', side: 'lateral', rear: 'posterior'}[edgeKinds[edge.id]] || 'sin asignar'}{edgeKinds[edge.id] && edgeLimits[edgeKinds[edge.id]] !== undefined && edgeLimits[edgeKinds[edge.id]] !== '' ? ` · retiro ${edgeLimits[edgeKinds[edge.id]]} m` : ''}</Tooltip>
        </Polyline>)}
        <MapBehavior geometry={geometry} placement={placement} placeOnClick={placeOnClick} onPlacementChange={onPlacementChange} frame={frame}/>
        <ScaleControl position="bottomleft" metric imperial={false}/>
      </MapContainer>
      <span className="footprint-north" aria-label="Norte geográfico">N ↑</span>
      {placing && <span className="footprint-map-updating" role="status">Ubicando la huella…</span>}
    </div>
    <div className="footprint-legend" aria-label="Leyenda de implantación"><span><i className="is-parcel"/>Predio</span><span><i className="is-existing"/>Huella existente</span><span><i className="is-extension"/>Ampliación propuesta</span></div>
    {reviewedLimit && <div className="footprint-legend footprint-envelope-legend" aria-label="Límite según retiros revisados">{hasEnvelope && <span><i className="is-envelope"/>Dentro de los retiros revisados</span>}<span><i className="is-excluded"/>Franja de retiro</span></div>}
    {noEnvelopeArea && <p className="footprint-envelope-empty" role="status">Los retiros revisados no dejan un área disponible dentro de este predio.</p>}
    {hasReviewed && <div className="footprint-legend footprint-setback-legend" aria-label="Estados de retiros revisados"><span><i className="is-setback-conflict"/>Conflicto</span><span><i className="is-setback-limit"/>En el límite</span><span><i className="is-setback-within"/>Dentro de los retiros revisados</span></div>}
    {hasReviewed && <ul className="footprint-map-checks" aria-label="Retiros por figura">{visibleChecks.filter(check => check.status !== 'pending').map(check =>
      <li key={`${check.role}:${check.id}`} className={`is-${check.status}`}><strong>{check.role === 'existing' ? 'Huella existente' : check.label || 'Ampliación'}</strong><span>{setbackStatusLabel(check)}</span></li>)}</ul>}
    <p className="footprint-fine">{reviewedLimit ? 'El límite sombreado usa los retiros revisados del IRM. Las distancias se comprueban por figura; las demás condiciones de construcción se revisan por separado.'
      : limitsActive ? 'Los avisos de distancia por figura están activos. La vista del límite de retiros todavía no está disponible.'
        : 'El mapa se centra en el predio vinculado. Para mostrar la franja de retiro, confirma la ubicación, los valores del IRM y los lados del predio.'}</p>
  </div>;
}
