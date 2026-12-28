
import React, { useEffect, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  GeoJSON,
  ScaleControl,
  useMap
} from 'react-leaflet';
import L from 'leaflet';
import {
  collectionBounds, geometryBounds, createParcelTileCache, viewportTiles,
  tileBounds, loadParcelTiles, NEARBY_BATCH_SIZE, NEARBY_RENDER_LIMIT
} from '../parcelMapData.js';

// ArcGIS public basemap endpoints.
// No API key required for these legacy public services.
// Check Esri's terms before production deployment.


const BASEMAPS = {
  streets: {
    name: 'Calles',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri and contributors',
    nativeZoom: 19
  },
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    nativeZoom: 19
  },

  topographic: {
    name: 'Topographic',
    url:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri and contributors',
    nativeZoom: 19
  },

  satellite: {
    name: 'Satellite',
    url:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri and imagery contributors',
    nativeZoom: 19
  }
};


// Keep Leaflet's canvas and tile placement synced with collapsible/resizable panels.
function ResizeWithContainer() {
  const map=useMap();
  useEffect(()=>{
    const element=map.getContainer();
    let frame=null;
    const refresh=()=>{
      if(frame!==null)cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>map.invalidateSize({pan:false,animate:false}));
    };
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(refresh):null;
    observer?.observe(element);
    window.addEventListener('resize',refresh);
    refresh();
    return ()=>{
      if(frame!==null)cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize',refresh);
    };
  },[map]);
  return null;
}

// Automatically zoom to a selected cadastral parcel.

function ZoomToParcel({ data }) {
  const map = useMap();

  useEffect(() => {
    if (!data?.features?.length) return;

    const box = collectionBounds(data);
    if (box) {
      const bounds = L.latLngBounds([[box[1],box[0]],[box[3],box[2]]]);
      map.fitBounds(bounds, {
        padding: [48, 48],
        maxZoom: 17
      });
    }
  }, [data, map]);

  return null;
}

// Only request features visible in the current map viewport. Never download
// the full Quito cadastre into the browser.
const PARCEL_SERVICE='https://geoquito.quito.gob.ec/server/rest/services/Hosted/predios_2026_feb/FeatureServer/5/query';
const PARCEL_ATTRIBUTES='https://geoquito.quito.gob.ec/server/rest/services/Hosted/predios_a_2024/FeatureServer/0/query';
const COLORS={nearby:'#91bd9e',searched:'#438cf7',selected:'#d85bea'};

const numberLabel=value=>value===null||value===undefined||value===''||!Number.isFinite(Number(value))?'No disponible':Number(value).toLocaleString('es-EC',{maximumFractionDigits:2})+' m²';

function nearbyParcelPopup(predio,attributes=null,error='') {
  const root=document.createElement('div');
  root.className='predio-info-popup';
  const heading=document.createElement('strong');heading.textContent='Predio '+predio;root.appendChild(heading);
  const row=(label,value)=>{const p=document.createElement('p');const b=document.createElement('b');b.textContent=label+': ';p.appendChild(b);p.appendChild(document.createTextNode(value));root.appendChild(p);};
  if(error){row('Catastro',error);return root;}
  if(!attributes){row('Catastro','Consultando atributos oficiales…');return root;}
  const land=attributes.area_terre,constructed=attributes.area_const;
  row('Parroquia',attributes.parroquia||'No disponible');
  row('Área de terreno',numberLabel(land));
  row('Área construida',numberLabel(constructed));
  const validLand=land!=null&&Number.isFinite(Number(land))&&Number(land)>0;
  const validBuilt=constructed!=null&&Number.isFinite(Number(constructed))&&Number(constructed)>=0;
  row('Construcción / terreno',validLand&&validBuilt?(100*Number(constructed)/Number(land)).toLocaleString('es-EC',{maximumFractionDigits:1})+'%':'No disponible');
  const note=document.createElement('small');note.textContent='Relación de superficies registradas; no equivale a COS ni huella construida.';root.appendChild(note);
  return root;
}

const MIN_PARCEL_ZOOM=16;
const MAX_DEPTH=5;
const MAX_QUERIES=64;


// Geometry-only preliminary screening. ArcGIS 2026 parcel features currently
// expose a predio identifier, not authoritative urban/rural or VU zoning.
function geometryAreaM2(geometry) {
  if(!geometry || !['Polygon','MultiPolygon'].includes(geometry.type)) return NaN;
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  return polygons.reduce((total,rings)=>total+Math.abs(L.GeometryUtil.geodesicArea(rings[0].map(([lng,lat])=>L.latLng(lat,lng))))-
    rings.slice(1).reduce((holes,ring)=>holes+Math.abs(L.GeometryUtil.geodesicArea(ring.map(([lng,lat])=>L.latLng(lat,lng)))),0),0);
}

function VisibleParcels({enabled,criteria,highlightMatches,queryActive=false}) {
  const map=useMap();
  const [features,setFeatures]=useState(null);
  const [status,setStatus]=useState('');
  const [selectedNearby,setSelectedNearby]=useState(null);
  const selectedNearbyRef=React.useRef(null);
  const selectedLayerRef=React.useRef(null);
  const attributesCache=React.useRef(new Map());
  // Completed fixed tiles are reusable across pans; incomplete tiles retain
  // their subdivision, never a false claim of complete spatial coverage.
  const cache=React.useRef(null);
  if(!cache.current)cache.current=createParcelTileCache({source:PARCEL_SERVICE});
  useEffect(()=>()=>cache.current.clear(),[]);
  useEffect(()=>{
    if(!enabled){setFeatures(null);setStatus('');return;}
    let timer=null,controller=null,seq=0;
    const publish=(bounds,message)=>{
      const visible=cache.current.visible(bounds,{maximum:NEARBY_RENDER_LIMIT,selected:selectedNearbyRef.current});
      setFeatures(previous=>previous?.features.length===visible.features.length&&
        previous.features.every((feature,index)=>feature===visible.features[index])
        ?previous:{type:'FeatureCollection',features:visible.features});
      setStatus(message+(visible.limited?` · límite visual: ${NEARBY_RENDER_LIMIT} de ${visible.available} polígonos cercanos; acerque el mapa`:''));
    };
    const update=()=>{
      if(timer)clearTimeout(timer);
      if(controller)controller.abort();
      const request=++seq;
      if(map.getZoom()<MIN_PARCEL_ZOOM){
        setFeatures(null);
        setStatus('Acérquese al zoom 16 para ver los predios cercanos.');
        return;
      }
      const viewport=map.getBounds();
      const bounds=[viewport.getWest(),viewport.getSouth(),viewport.getEast(),viewport.getNorth()];
      publish(bounds,'Cargando predios del área visible…');
      timer=setTimeout(async()=>{
        controller=new AbortController();
        const signal=controller.signal;
        const coverage=viewportTiles(bounds,MAX_QUERIES);
        const requestTile=async(tile,requestSignal)=>{
          const [west,south,east,north]=tileBounds(tile);
          const params=new URLSearchParams({
            where:'1=1',
            geometry:JSON.stringify({xmin:west,ymin:south,xmax:east,ymax:north,spatialReference:{wkid:4326}}),
            geometryType:'esriGeometryEnvelope',inSR:'4326',
            spatialRel:'esriSpatialRelIntersects',outFields:'predio',
            returnGeometry:'true',outSR:'4326',
            resultRecordCount:String(NEARBY_BATCH_SIZE+1),f:'geojson'
          });
          const bounded=new AbortController();
          const cancel=()=>bounded.abort();
          requestSignal.addEventListener('abort',cancel,{once:true});
          if(requestSignal.aborted)bounded.abort();
          let timedOut=false;
          const timeout=setTimeout(()=>{timedOut=true;bounded.abort();},30000);
          try{
            const response=await fetch(PARCEL_SERVICE+'?'+params,{signal:bounded.signal});
            if(!response.ok)throw new Error('HTTP '+response.status);
            return await response.json();
          }catch(error){
            if(timedOut)throw new Error('La consulta municipal superó 30 segundos.');
            throw error;
          }finally{clearTimeout(timeout);requestSignal.removeEventListener('abort',cancel);}
        };
        try{
          const result=await loadParcelTiles(cache.current,coverage.tiles,{
            fetchTile:requestTile,signal,maxQueries:MAX_QUERIES,maxDepth:MAX_DEPTH,
            onProgress:({completed})=>{
              if(request===seq&&!signal.aborted)publish(bounds,completed+' áreas disponibles · cargando límites…');
            }
          });
          if(request!==seq||signal.aborted)return;
          publish(bounds,'Consulta terminada'+(coverage.limited||result.limited?' · cobertura parcial; acerque el mapa':'')+' · catastro 2026');
        }catch(error){
          if(error.name==='AbortError'||request!==seq)return;
          publish(bounds,'No se cargaron todos los límites. Mueve el mapa para volver a intentarlo.');
        }
      },300);
    };
    map.on('moveend',update);
    update();
    return ()=>{seq++;if(timer)clearTimeout(timer);if(controller)controller.abort();map.off('moveend',update);};
  },[map,enabled]);
  const min=Number(criteria?.min),max=Number(criteria?.max);
  // A refreshed municipal polygon can keep its identifier while its shape
  // changes. React-Leaflet needs a new layer for each immutable data revision.
  const nearbyRevision=React.useRef(0);
  const nearbyLayerKey=React.useMemo(()=>`${++nearbyRevision.current}:${queryActive}`,[features,queryActive]);
  const validRange=criteria && criteria.min!=='' && criteria.max!=='' && min>0 && max>=min;
  const advanced=criteria?.landClass!=='all'||criteria?.housingType!=='all'||criteria?.occupation!=='all';
  const highlight=Boolean(highlightMatches&&validRange&&!advanced);
  const matchIds=React.useMemo(()=>{
    if(!highlight)return new Set();
    return new Set((features?.features||[]).filter(feature=>{
      const area=geometryAreaM2(feature.geometry);
      return Number.isFinite(area)&&area>=min&&area<=max;
    }).map(feature=>String(feature.properties?.predio??feature.id??'')));
  },[features,highlight,min,max]);
  return <>
    {features?.features?.length>0&&<GeoJSON interactive={!queryActive} className="predio-nearby-interactive"
      key={nearbyLayerKey} data={features}
      style={feature=>{
        const id=String(feature.properties?.predio??feature.id??'');
        const isSelected=selectedNearby===id;
        const match=highlight&&matchIds.has(id);
        return {color:isSelected?COLORS.selected:match?'#d8ae4d':COLORS.nearby,
          weight:isSelected?4:match?2.5:1.6,
          opacity:1,fillColor:isSelected?COLORS.selected:match?'#d8ae4d':COLORS.nearby,
          fillOpacity:isSelected?.48:match?.28:0};
      }}
      onEachFeature={(feature,layer)=>{
        const id=String(feature.properties?.predio??feature.id??'');
        if(!id)return;
        suppressParcelFocus(layer);
        // No tooltip box on parcel hover or selection.
        layer.on('click',async()=>{
          if(selectedNearbyRef.current===id){
            selectedNearbyRef.current=null;
            selectedLayerRef.current=null;
            setSelectedNearby(null);
            layer.setStyle({color:COLORS.nearby,weight:1.6,fillOpacity:0});
            layer.closePopup();
            return;
          }
          if(selectedLayerRef.current&&selectedLayerRef.current!==layer){
            selectedLayerRef.current.setStyle({color:COLORS.nearby,weight:1.6,fillOpacity:0});
            selectedLayerRef.current.closePopup();
          }
          selectedNearbyRef.current=id;
          selectedLayerRef.current=layer;
          setSelectedNearby(id);
          layer.setStyle({color:COLORS.selected,weight:4,fillColor:COLORS.selected,fillOpacity:.48});
          layer.bindPopup(nearbyParcelPopup(id,attributesCache.current.get(id)||null),{
            maxWidth:290,autoPan:false
          }).openPopup();
          if(attributesCache.current.has(id))return;
          try{
            const params=new URLSearchParams({f:'json',
              where:"n_predio = '"+id.replace(/'/g,"''")+"'",
              outFields:'n_predio,parroquia,area_terre,area_const',
              returnGeometry:'false',resultRecordCount:'1'});
            const response=await fetch(PARCEL_ATTRIBUTES+'?'+params);
            if(!response.ok)throw new Error('HTTP '+response.status);
            const payload=await response.json();
            if(payload.error)throw new Error(payload.error.message||'Error catastral');
            const attributes=payload.features?.[0]?.attributes;
            if(!attributes){
              layer.setPopupContent(nearbyParcelPopup(id,null,'Sin atributos coincidentes en catastro 2024'));
              return;
            }
            attributesCache.current.set(id,attributes);
            layer.setPopupContent(nearbyParcelPopup(id,attributes));
          }catch(error){
            layer.setPopupContent(nearbyParcelPopup(id,null,'Consulta no disponible: '+error.message));
          }
        });
      }}/>}
    {highlightMatches&&<div role="status" style={{fontSize:12,padding:'6px 10px',color:'#c9e2e0',background:'#173038'}}>
      {!validRange?'Introduzca un rango de superficie válido.':advanced?'La clasificación, VU/VB/VM y ocupación requieren cruce PUGS; no se resaltan coincidencias sin verificar.':highlight?('Coincidencias preliminares por área geométrica visible: '+matchIds.size+'. No verifica PUGS ni superficie oficial.'):'Active el resaltado para ver coincidencias por área.'}
    </div>}
    {status&&<div className="leaflet-top leaflet-right" style={{pointerEvents:'none',marginTop:62}}><div className="leaflet-control" style={{background:'rgba(255,255,255,.94)',color:'#263238',padding:'5px 8px',margin:'0 8px',fontSize:11,maxWidth:180,borderRadius:6}}>{status}</div></div>}
  </>;
}

// SVG paths can acquire a browser-native rectangular focus box on click.
// Remove pointer-created focus at the layer level rather than relying on CSS.
function suppressParcelFocus(layer) {
  const element=layer.getElement?.();
  if(element){
    element.setAttribute('tabindex','-1');
    element.setAttribute('focusable','false');
  }
  layer.on('add',()=>{
    const path=layer.getElement?.();
    if(path){
      path.setAttribute('tabindex','-1');
      path.setAttribute('focusable','false');
    }
  });
  layer.on('click',()=>{
    const path=layer.getElement?.();
    if(path&&typeof path.blur==='function')path.blur();
  });
}

function SearchResultsLayer({results,selected,onSelect,queryKey}) {
  const map=useMap();
  // Keep the layers (and their open popup) alive when selection changes.
  // GeoJSON data is immutable in react-leaflet, but its style prop is reactive.
  // Only replace the layer when the actual result data changes.
  const layerRevision=React.useRef(0);
  const resultLayerKey=React.useMemo(()=>++layerRevision.current,[results]);
  const fittedQuery=React.useRef(null);
  const focusedSelection=React.useRef(null);
  const resultLayers=React.useRef(null);
  const onSelectRef=React.useRef(onSelect);
  useEffect(()=>{onSelectRef.current=onSelect;},[onSelect]);
  useEffect(()=>{
    if(!results?.features?.length){
      // A temporary empty PUGS filter does not begin a new search.
      if(!queryKey)fittedQuery.current=null;
      return;
    }
    // Appending the overview or changing card pages must not reset a user's
    // camera. A different query still gets its initial neighborhood view.
    const fitIdentity=queryKey||results;
    if(fittedQuery.current===fitIdentity)return;
    // The first 50 GIS results may span the whole DMQ. fitBounds(all) zooms
    // out excessively, so find a representative parcel centroid near the
    // mean of the returned parcel centers and start at neighborhood scale.
    const centers=results.features.flatMap(feature=>{
      if(!feature.geometry)return [];
      const bounds=geometryBounds(feature.geometry);
      return bounds?[L.latLng((bounds[1]+bounds[3])/2,(bounds[0]+bounds[2])/2)]:[];
    });
    if(!centers.length)return;
    fittedQuery.current=fitIdentity;
    const mean=L.latLng(
      centers.reduce((sum,p)=>sum+p.lat,0)/centers.length,
      centers.reduce((sum,p)=>sum+p.lng,0)/centers.length
    );
    const representative=centers.reduce((best,p)=>
      mean.distanceTo(p)<mean.distanceTo(best)?p:best,centers[0]);
    map.invalidateSize({pan:false,animate:false});
    map.setView(representative,16,{animate:false});
  },[results,map,queryKey]);
  useEffect(()=>{
    if(!selected){focusedSelection.current=null;return;}
    if(!results?.features?.length)return;
    const feature=results.features.find(f=>String(f.properties?.n_predio)===String(selected));
    if(!feature)return;
    // PH records can share identical parent-lot polygons. Keep the chosen
    // parcel above coincident outlines, including after the overview remounts.
    resultLayers.current?.eachLayer(layer=>{
      if(String(layer.feature?.properties?.n_predio)===String(selected))layer.bringToFront?.();
    });
    const previous=focusedSelection.current;
    if(previous?.id===String(selected)&&previous.geometry===feature.geometry&&previous.queryKey===queryKey)return;
    const box=geometryBounds(feature.geometry);
    if(box){
      focusedSelection.current={id:String(selected),geometry:feature.geometry,queryKey};
      const bounds=L.latLngBounds([[box[1],box[0]],[box[3],box[2]]]);
      map.invalidateSize({pan:false,animate:false});
      map.fitBounds(bounds,{padding:[50,50],maxZoom:18});
    }
  },[selected,results,map,queryKey]);
  if(!results?.features?.length)return null;
  return <>
    <GeoJSON key={resultLayerKey} ref={resultLayers} data={results}
      style={feature=>{
        const id=String(feature.properties?.n_predio||'');
        // An automatically detected nearest parcel is NOT a user selection.
        const active=selected!=null&&id===String(selected);
        return {color:active?COLORS.selected:COLORS.searched,weight:active?4:2.4,fillColor:active?COLORS.selected:COLORS.searched,fillOpacity:active?.55:.22};
      }}
      onEachFeature={(feature,layer)=>{
        const id=String(feature.properties?.n_predio||'');
        suppressParcelFocus(layer);
        // Show the existing cadastral details without the black focus box.
        layer.bindPopup(nearbyParcelPopup(id,feature.properties||{}),{
          maxWidth:290,autoPan:false
        });
        layer.on('click',event=>{
          // A blue GIS result always becomes the active card immediately.
          // Stop the same click reaching nearby cadastral layers below it.
          if(event.originalEvent)L.DomEvent.stopPropagation(event.originalEvent);
          onSelectRef.current?.(id);
        });
      }}/>
    <div className="leaflet-bottom leaflet-right" style={{pointerEvents:'none',marginBottom:42}}>
      <div className="leaflet-control" style={{background:'#10262be8',color:'#eaf2f1',padding:'8px 10px',fontSize:12,borderRadius:8,margin:10}}>
        {results.features.length} polígonos preliminares · {selected?'Seleccionado: '+selected:'Ningún predio seleccionado'}
      </div>
    </div>
  </>;
}

// Main cadastral map component.

export default function ParcelMap({ data, criteria, searchResults, selectedSearchPredio, onSelectSearchPredio, searchQueryKey }) {
  const [basemap, setBasemap] = useState('streets');
  const [showNearbyParcels,setShowNearbyParcels]=useState(true);
  const [highlightMatches,setHighlightMatches]=useState(false);

  const selectedBasemap = BASEMAPS[basemap];

  return (
    <div className="parcel-map-wrapper">

      {/* Basemap selector */}

      <div
        style={{display:'flex',flexWrap:'wrap',gap:4,maxWidth:'100%',boxSizing:'border-box'}}
        className="basemap-switcher"
        role="group"
        aria-label="Seleccionar mapa base"
      >
        <button
          type="button"
          className={basemap === 'streets' ? 'active' : ''}
          aria-pressed={basemap === 'streets'}
          onClick={() => setBasemap('streets')}
        >
          Calles
        </button>

        <button type="button" className={basemap === 'osm' ? 'active' : ''}
          aria-pressed={basemap === 'osm'} onClick={() => setBasemap('osm')} title="OpenStreetMap">OSM</button>
        <button
          type="button"
          className={basemap === 'topographic' ? 'active' : ''}
          aria-pressed={basemap === 'topographic'}
          onClick={() => setBasemap('topographic')}
        >
          Topográfico
        </button>

        <button
          type="button"
          className={basemap === 'satellite' ? 'active' : ''}
          aria-pressed={basemap === 'satellite'}
          onClick={() => setBasemap('satellite')}
        >
          Satélite
        </button>
      </div>

      <label className="parcel-layer-toggle" style={{display:'flex',alignItems:'center',gap:6,margin:'8px 0',fontSize:13}}>
        <input type="checkbox" checked={showNearbyParcels} onChange={e=>setShowNearbyParcels(e.target.checked)}/>
        Mostrar predios cercanos
      </label>
      {criteria&&<label className="parcel-layer-toggle" style={{display:'flex',alignItems:'center',gap:6,margin:'8px 0',fontSize:13}}>
        <input type="checkbox" checked={highlightMatches} onChange={e=>setHighlightMatches(e.target.checked)}/>
        Resaltar predios que coinciden con los criterios
      </label>}
      {/* Leaflet map */}

      <div className="parcel-color-legend" aria-label="Leyenda de selección de predios">
        <span><i style={{background:COLORS.nearby}}/>Predios cercanos</span>
        <span><i style={{background:COLORS.searched}}/>Resultados</span>
        <span><i style={{background:COLORS.selected}}/>Seleccionado</span>
      </div>
      <MapContainer
        center={[-0.200, -78.430]}
        zoom={17}
        minZoom={2}
        maxZoom={19}
        zoomSnap={1}
        zoomDelta={1}
        scrollWheelZoom={true}
        zoomControl={true}
        className="map"
      >

        <ResizeWithContainer />

        {/* ArcGIS basemap */}

        <TileLayer
          key={basemap}
          url={selectedBasemap.url}
          attribution={selectedBasemap.attribution}
          maxNativeZoom={selectedBasemap.nativeZoom}
          maxZoom={19}
        />

        <VisibleParcels enabled={showNearbyParcels} criteria={criteria} highlightMatches={highlightMatches} queryActive={Boolean(searchResults?.features?.length)}/>
        <SearchResultsLayer results={searchResults} selected={selectedSearchPredio} onSelect={onSelectSearchPredio} queryKey={searchQueryKey}/>

        {/* Municipal cadastral polygons */}

        {data && (
          <GeoJSON
            // The municipal layer does not consistently provide "fid".
            // Key by the searched parcel's actual identifiers and geometry so
            // switching between individual searches replaces the Leaflet layer.
            key={JSON.stringify(data.features.map(feature=>[
              feature.properties?.n_predio??feature.properties?.predio??feature.id,
              feature.properties?.clave_cata,
              feature.geometry
            ]))}
            data={data}
            style={{
              color: COLORS.selected,
              weight: 4.5,
              opacity: 1,
              fillColor: COLORS.selected,
              fillOpacity: basemap === 'satellite' ? 0.32 : 0.46
            }}
            onEachFeature={(feature,layer)=>{
              const id=feature.properties?.n_predio??feature.properties?.predio;
              suppressParcelFocus(layer);
              // No tooltip box on the selected parcel.
              // Individual lookup is an explicit selection for either audience.
              layer.bringToFront();
            }}
          />
        )}

        {/* Automatically focus on property */}

        <ZoomToParcel data={data} />

        {/* Metric scale bar */}

        <ScaleControl
          position="bottomleft"
          metric={true}
          imperial={false}
        />

      </MapContainer>
    </div>
  );
}
