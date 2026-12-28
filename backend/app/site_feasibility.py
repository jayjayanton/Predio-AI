"""Parcel-scale preliminary geographic screening. Evidence, not certification."""
from __future__ import annotations

import asyncio
import base64
from collections import OrderedDict
from datetime import datetime, timezone, timedelta
import io
import math
import re
import textwrap
from urllib.parse import urlparse, urlencode

import fitz
import httpx
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pyproj import Geod, Transformer
from shapely.geometry import Point, box, shape, mapping
from shapely.ops import transform, unary_union
from shapely import make_valid
from shapely.errors import GEOSException
from .location_analysis import transform_coordinates, SIRES_BOUNDS
from .spatial_geometry import valid_polygon, project_polygon, PROJECTION, transfer_limit
from .atlas_context import ATLAS, load_atlas, neighborhood, atlas_link
from .geotechnical_context import nearby_observations, SOURCE as GEOTECH_SOURCE, CITATION as GEOTECH_CITATION

BASE = "https://geoquito.quito.gob.ec/server/rest/services/"
CADASTRE = BASE + "Hosted/predios_2026_feb/FeatureServer/5"
PUGS = BASE + "web_reference_dmot/plan_de_uso_y_gestion_del_suelo_2024/MapServer/"
IIGE = "https://capas.geoenergia.gob.ec/arcgis/rest/services/GEOLOGIA_100k_v/MapServer/"
IIGE_GENERAL = "https://capas.geoenergia.gob.ec/arcgis/rest/services/Geologia_General/MapServer/0"
DEM_SOURCE = "https://copernicus-dem-30m.s3.amazonaws.com/"
STAC = "https://earth-search.aws.element84.com/v1/search"
IGM_ORTHO = "https://www.geoportaligm.gob.ec/orto/toma2023/wms"
IGM_ORTHO_LAYER = "otf_uem3_20230612_lloa_tambillo_llano_chico_alangasi_30cm_5k"
IGM_ORTHO_BOUNDS = (-78.69137318722524,-0.4886153840292758,-78.32576408271193,0.0003565185338522)
SENTINEL_INFO = "https://registry.opendata.aws/sentinel-2-l2a-cogs/"
DEM_INFO = "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM"
PROJECT_TYPES = {"apartments": "Conjunto de departamentos", "housing": "Vivienda residencial", "subdivision": "Urbanización / subdivisión", "commercial": "Proyecto comercial"}
HAZARD_COLORS = {"muy alto":"#ab4b40","alto":"#d98648","moderado":"#e2bb5e","medio":"#e2bb5e","bajo":"#77a879","muy bajo":"#428567"}
PALETTE = ["#849c79", "#d5bd78", "#c78b69", "#a27694", "#769eae", "#ab9bcb", "#e0a685"]
SLOPE_COLORS = ["#468364", "#a3bb75", "#e8cd79", "#d69155", "#a84b42"]
SLOPE_LABELS = ["0–5%", "5–15%", "15–30%", "30–45%", "≥45%"]
PILOT = {
    "predio": "247315", "sector": "CARMEN BAJO", "parish": "LLANO CHICO",
    "date": "2026/08/04", "area": 10000.0, "graphic_area": 10092.7,
    "cos_pb": 80.0, "cos_total": 240.0, "floors": 3, "height": 12, "general_max_floors": None, "general_max_status": "not_assigned",
    "land_use": "(RUM-2) Residencial Urbano de Media Densidad tipo 2",
    "regularized": "NO", "rights": "SI", "services": "SI",
    "point": {"x": 504667.74, "y": 9986343.50},
    "flags": [
        "Afectaciones especiales Sierra Hermosa y Carmen Bajo: el IRM exige informe de gestión de riesgos previo al licenciamiento.",
        "El IRM requiere replanteo vial para definir afectación.",
        "El IRM requiere regularizar excedentes o diferencias de superficie antes de habilitación o edificación.",
        "Predio en derechos y acciones: verificar titularidad y autorizaciones.",
    ],
}
LIMIT = 15 * 1024 * 1024


def parse_number(value):
    s = value.strip().split()[0]
    if "," in s and "." in s:
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", "") if re.fullmatch(r"\d{1,3}(?:,\d{3})+", s) else s.replace(",", ".")
    try:
        v = float(s)
        return v if math.isfinite(v) and v >= 0 else None
    except (ValueError, IndexError):
        return None


def _rows(page):
    lines = []
    for block in page.get_text("dict", flags=fitz.TEXTFLAGS_TEXT).get("blocks", []):
        for line in block.get("lines", []):
            value = "".join(s["text"] for s in line["spans"]).strip()
            if value:
                lines.append((*line["bbox"], value))
    return lines


def parse_irm(content: bytes) -> dict:
    """Extract only whitelisted fields; never return owner names, IDs or raw PDF."""
    if not content.startswith(b"%PDF-") or len(content) > LIMIT:
        raise ValueError("Selecciona un IRM PDF válido de hasta 15 MB.")
    with fitz.open(stream=content, filetype="pdf") as doc:
        if not 1 <= len(doc) <= 20:
            raise ValueError("El IRM debe tener entre 1 y 20 páginas.")
        all_text = "\n".join(p.get_text()[:25000] for p in doc)
        if not re.search(r"INFORME\s+DE\s+REGULACI[ÓO]N\s+METROPOLITANA", all_text, re.I):
            raise ValueError("No se reconoció un IRM de Quito. Verifica que el PDF tenga texto seleccionable.")
        rows = [_rows(p) for p in doc]
        def val(label, *, pages=None, before_previous=False, column=None, allow_na=False):
            values = []
            for i, lines in enumerate(rows):
                if pages is not None and i not in pages:
                    continue
                prior = min([r[1] for r in lines if "ORDENANZA ANTERIOR" in r[4].upper()] or [float("inf")])
                for x0,y0,x1,y1,t in lines:
                    if not re.fullmatch(label, t.strip(), re.I) or (before_previous and y0 >= prior) or (column=="left" and x0>=doc[i].rect.width*.45) or (column=="right" and x0<doc[i].rect.width*.45):
                        continue
                    right = sorted((r for r in lines if r[0] >= x1-1 and abs((r[1]+r[3]-y0-y1)/2) < 3.6), key=lambda r:r[0])
                    if right and right[0][4].strip().upper() not in ({"","-"} if allow_na else {"N/A", "-", ""}):
                        values.append(right[0][4][:180])
            vals = list(dict.fromkeys(values))
            return vals[0] if len(vals) == 1 else None
        pid = val(r"N[uú]mero de predio\s*:", pages=[0])
        if not pid or not re.fullmatch(r"\d{1,15}", pid):
            raise ValueError("No se detectó un número de predio inequívoco. Revisa el PDF.")
        xy = val(r"Coordenadas SIRES\s*[-–]?\s*DMQ\s*:", pages=[0])
        m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)\s*", xy or "")
        point = {"x": float(m[1]), "y": float(m[2])} if m else None
        def numeric(label, **kwargs):
            v = val(label, **kwargs)
            return parse_number(v) if v else None
        flags = []
        # Do not infer absence when text is missing; generic notes are excluded.
        review_text = "\n".join(doc[i].get_text()[:25000] for i in range(min(2,len(doc))))
        if re.search(r"Lote obligado a obtener[\s\S]{0,400}gesti[óo]n de riesgos", review_text, re.I):
            flags.append("El IRM exige informe de la entidad responsable de gestión de riesgos antes del licenciamiento.")
        if re.search(r"REPLANTEO\s+VIAL", review_text, re.I):
            flags.append("El IRM requiere replanteo vial para definir afectación.")
        regular = val(r"[ÁA]rea regularizada\s*:", pages=[0])
        rights = val(r"En derechos y acciones\s*:", pages=[0])
        if (regular or "").upper() == "NO" or re.search(r"regularizaci[óo]n de excedentes", review_text, re.I):
            flags.append("Revisar y regularizar diferencias de superficie antes de habilitación o edificación.")
        if (rights or "").upper() in {"SI", "SÍ"}:
            flags.append("Predio en derechos y acciones: verificar titularidad y autorizaciones.")
        date = re.search(r"FECHA DE CONSULTA\s*(\d{4}[/\-]\d{2}[/\-]\d{2})", all_text)
        general_max=val(r"N[uú]mero de pisos\s*:",pages=[0],column="right",allow_na=True)
        max_code=val(r"C[oó]digo edif\. m[aá]xima\s*:",pages=[0],column="right",allow_na=True)
        max_num=parse_number(general_max) if general_max else None
        max_status="not_assigned" if (general_max or "").upper()=="N/A" or (max_code or "").upper()=="N/A" else "assigned" if max_num is not None else "unknown"
        return {
            "predio": pid, "point": point, "date": date[1] if date else None,
            "sector": val(r"Barrio/Sector\s*:", pages=[0]), "parish": val(r"Parroquia\s*:", pages=[0]),
            "area": numeric(r"[ÁA]rea seg[uú]n escritura\s*:", pages=[0]),
            "graphic_area": numeric(r"[ÁA]rea gr[aá]fica\s*\(Sistema catastral\)\s*:", pages=[0]),
            "cos_pb": numeric(r"COS PB\s*:", before_previous=True,column="left"),
            "cos_total": numeric(r"COS total\s*:", before_previous=True,column="left"),
            "floors": numeric(r"N[uú]mero de pisos\s*:", before_previous=True,column="left"),
            "height": numeric(r"Altura de pisos\s*:", before_previous=True,column="left"),
            "general_max_floors": max_num if max_status=="assigned" else None, "general_max_status":max_status,
            "land_use": val(r"Uso suelo espec[ií]fico\s*:", pages=[0]),
            "regularized": regular, "rights": rights,
            "services": val(r"Factibilidad de servicios\s*:?", before_previous=True),
            "flags": flags,
        }


def geographic(irm):
    p = irm.get("point")
    if p:
        try:
            g = transform_coordinates(p["x"], p["y"], "ESRI:103985")["geographic"]
            return Point(g["longitude"], g["latitude"])
        except ValueError:
            pass
    return None


async def query(client, url, params):
    # Bounded response; failure and transfer limits are never reported as no hazard.
    async with client.stream("GET", url + "/query", params=params, timeout=18) as response:
        response.raise_for_status()
        chunks = bytearray()
        async for data in response.aiter_bytes():
            chunks.extend(data)
            if len(chunks) > 6_000_000:
                raise ValueError("Respuesta geográfica demasiado extensa")
    import json
    payload = json.loads(chunks)
    if payload.get("error") or payload.get("type") != "FeatureCollection" or not isinstance(payload.get("features"), list) or transfer_limit(payload) is True:
        raise ValueError("Respuesta incompleta o no válida")
    if len(payload["features"]) >= params.get("resultRecordCount", 150):
        raise ValueError("Límite de registros")
    return payload["features"]


async def retrieve_parcel(client, irm, ref):
    try:
        features = await query(client, CADASTRE, {"where": "predio = " + str(int(irm["predio"])), "f": "geojson", "outFields": "predio", "returnGeometry": "true", "outSR": 4326, "resultRecordCount": 5})
        if len(features) != 1 or str(features[0]["properties"]["predio"]) != str(int(irm["predio"])):
            raise ValueError("Predio no unívoco")
        polygon = valid_polygon(features[0]["geometry"])
        if ref is not None and project_polygon(polygon).distance(transform(PROJECTION.transform, ref)) > 50:
            raise ValueError("El punto IRM no coincide con la geometría catastral")
        if project_polygon(polygon).area > 2_000_000:
            raise ValueError("Predio demasiado extenso para el análisis acotado")
        return polygon, "Geometría catastral 2026, referencia preliminar; no es levantamiento topográfico."
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        return None, "No se obtuvo una geometría única y concordante. Solo contexto del punto documental, si está disponible."


def bbox_for(geom, meters=350):
    # At Quito, 0.00001 degree ≈ 1.1 m; buffer slightly larger than requested.
    west, south, east, north = geom.bounds
    delta = meters / 110000
    return (west-delta, south-delta, east+delta, north+delta)


def square_bounds(bounds):
    w,s,e,n=bounds
    span=max(e-w,n-s); x=(w+e)/2; y=(s+n)/2
    return x-span/2,y-span/2,x+span/2,y+span/2


def satellite_link(target):
    p=target.representative_point()
    return "https://www.google.com/maps/@?"+urlencode({"api":1,"map_action":"map","center":f"{p.y:.7f},{p.x:.7f}","zoom":18,"basemap":"satellite"})


async def cadastre_context(client, parcel, ref, predio):
    target=parcel if parcel is not None else ref
    if target is None:
        return unavailable("cadastre_context","Entorno catastral",CADASTRE)
    projected=transform(PROJECTION.transform,target)
    for radius in (250,150):
        try:
            bounds=square_bounds(bbox_for(target,radius+10))
            features=await query(client,CADASTRE,{"where":"1=1","geometry":",".join(map(str,bounds)),"geometryType":"esriGeometryEnvelope","inSR":4326,"outSR":4326,"spatialRel":"esriSpatialRelIntersects","outFields":"predio","returnGeometry":"true","f":"geojson","resultRecordCount":2000})
            neighbors={}; skipped=0
            for f in features:
                try:
                    pid=str(f["properties"]["predio"])
                    if pid==str(predio): continue
                    g=valid_polygon(f["geometry"])
                    if projected.distance(project_polygon(g))<=radius:
                        neighbors.setdefault(pid,[]).append(g)
                except (ValueError,KeyError,TypeError,GEOSException):
                    skipped+=1
            polygons=[unary_union(g) for g in neighbors.values()]
            return {"key":"cadastre_context","title":"Entorno catastral","source":CADASTRE,"status":"available" if polygons else "no_features",
                "summary":f"{len(neighbors)} predios distintos devueltos dentro de {radius} m del {'predio' if parcel is not None else 'punto IRM'}.",
                "detail":f"Catastro municipal 2026: contornos de lotes vecinos, sin datos de titulares. Distancia mínima en UTM 17S. {skipped} geometrías o registros inválidos excluidos. Límite de consulta reducido a 150 m si la consulta de 250 m no fue completa. No certifica linderos físicos ni ausencia de otros lotes.",
                "metrics":{"neighbor_count":len(neighbors),"radius_m":radius,"invalid_records":skipped},
                "image":chart(bounds,parcel,ref,neighbors=polygons,title="Predio y lotes catastrales vecinos")}
        except (httpx.HTTPError,ValueError,KeyError,TypeError,GEOSException):
            continue
    return unavailable("cadastre_context","Entorno catastral",CADASTRE,"No se obtuvo una consulta completa de lotes vecinos.")


def geotech_profile(site):
    """Draw only documented depth intervals and measured SPT N at the source location."""
    rec=site["records"]
    intervals=[v for v in rec["uscs"] if v["top_m"] is not None and v["base_m"] is not None and v["base_m"]>v["top_m"]]
    tests=[v for v in rec["spt"] if v["n"] is not None]
    if not intervals or not tests:return None
    depth=max([v["base_m"] for v in intervals]+[v["depth_m"] for v in tests])
    if depth<=0:return None
    im=Image.new("RGB",(800,600),"#f5f7f5"); d=ImageDraw.Draw(im)
    d.text((24,15),"Perfil histórico observado (NO corresponde al predio)",font=font(20),fill="#183d37")
    d.text((24,47),f"{site['id']}  |  Distancia al predio/punto: {site['distance_m']} m",font=font(16),fill="#243b34")
    top,bottom=108,515
    def y(v):return top+v/depth*(bottom-top)
    d.text((12,78),"Prof. (m)",font=font(14),fill="#243b34")
    d.text((100,78),"USCS",font=font(14),fill="#243b34")
    d.text((330,78),"SPT · N (golpes)",font=font(14),fill="#243b34")
    step=1 if depth<=10 else 2 if depth<=25 else 5 if depth<=50 else 10
    for meter in sorted(set(range(0,int(depth)+1,step)) | {depth}):
        yy=y(meter);d.line((75,yy,760,yy),fill="#c7d2cb");d.text((64,yy),f"{meter:g}",font=font(13),fill="#243b34",anchor="rm")
    palette={"ML":"#d7be83","SM":"#a9c3a0","SC":"#bd8e78","CL":"#b5a1c7","MH":"#d1c5a6","CH":"#b6a2a2"}
    for v in intervals:
        a,b=y(v["top_m"]),y(v["base_m"])
        d.rectangle((85,a,265,b),fill=palette.get(v["class"],"#a7b8c6"),outline="#536c61")
        if b-a>=17:d.text((175,(a+b)/2),v["class"],anchor="mm",font=font(14),fill="#183d37")
    maxn=max(10,math.ceil(max(v["n"] for v in tests)/10)*10)
    for n in range(0,maxn+1,max(10,math.ceil(maxn/6/10)*10)):
        x=330+410*n/maxn;d.line((x,top,x,bottom),fill="#d5ded8");d.text((x,top-4),str(n),font=font(12),fill="#243b34",anchor="ms")
    for v in tests:
        xx=330+410*v["n"]/maxn; yy=y(v["depth_m"])
        d.ellipse((xx-5,yy-5,xx+5,yy+5),fill="#b06d35",outline="white")
        d.text((xx-9,yy-3),str(v["n"]).rstrip("0").rstrip(".") if "." in str(v["n"]) else str(v["n"]),font=font(12),fill="#243b34",anchor="rs")
    d.text((24,548),"USCS: intervalos registrados. Puntos: valores N reportados, sin interpolación.",font=font(14),fill="#243b34")
    d.text((24,570),"QUITO/GEO-299 v1.1 · Coordenadas pueden ser estimadas.",font=font(13),fill="#536c61")
    return png(im)


def geotech_context(parcel,ref):
    metrics=nearby_observations(parcel,ref)
    if metrics is None:return unavailable("subsurface","Evidencia geotécnica del subsuelo",GEOTECH_SOURCE)
    target=parcel if parcel is not None else ref
    detail=GEOTECH_CITATION+" Estudios históricos, no investigación del terreno analizado. Distancias mínimas al predio o punto IRM; cero indica ubicación cartográfica dentro del predio, no verificación de campo. Coordenadas y Vs30 pueden ser estimadas; profundidad 0 m indica muestra superficial. No se interpola resistencia, agua subterránea ni profundidad a roca."
    if not metrics["location_count"]:
        return {"key":"subsurface","title":"Evidencia geotécnica del subsuelo","source":GEOTECH_SOURCE,"status":"no_features","summary":"Sin observaciones publicadas devueltas dentro de 2 km; no implica ausencia de estudios.","detail":detail,"metrics":metrics}
    pts=[(Point(p["longitude"],p["latitude"]),"#387a91",None) for p in metrics["points"]]
    pts.extend((Point(p["longitude"],p["latitude"]),"#c67b31",p["map_label"]) for p in metrics["sites"])
    summary=f"{metrics['location_count']} ubicaciones históricas dentro de 2 km; más cercana a {metrics['nearest_m']} m."
    if metrics["nearest_spt_m"] is not None:summary+=f" SPT más cercano: {metrics['nearest_spt_m']} m."
    profile=next((s for s in metrics["sites"] if s["records"]["spt"] and s["records"]["uscs"]),None)
    return {"key":"subsurface","title":"Evidencia geotécnica del subsuelo","source":GEOTECH_SOURCE,"status":"available","summary":summary,"detail":detail,"metrics":metrics,"profile_image":geotech_profile(profile) if profile else None,
            "image":chart(bbox_for(target,2100),parcel,ref,points=pts,legend=[("Ubicaciones publicadas","#387a91"),("Estudios seleccionados","#c67b31")],title="Estudios geotécnicos históricos · 2 km")}


def png(img):
    b = io.BytesIO()
    img.save(b, format="PNG", optimize=True)
    return base64.b64encode(b.getvalue()).decode("ascii")


def font(size):
    try:
        return ImageFont.truetype("DejaVuSans.ttf", size)
    except OSError:
        return ImageFont.load_default(size=size)


def chart(bounds, parcel, ref, overlays=(), raster=None, legend=(), title="", clip_to_parcel=False,neighbors=(),points=(),parcel_color="#143b4b"):
    """Original north-up data map. Only supplied source geometry/pixels are drawn."""
    width, height = 800, 600
    w,s,e,n = bounds
    # Square metric viewport to preserve geography near equator.
    span = max(e-w,n-s)
    center_x, center_y = (w+e)/2, (n+s)/2
    w,e,s,n = center_x-span/2,center_x+span/2,center_y-span/2,center_y+span/2
    x0,y0,side=24,47,490
    def xy(x,y):
        return (x0+(x-w)/(e-w)*side, y0+(n-y)/(n-s)*side)
    im = Image.new("RGB",(width,height),"#f5f7f5")
    d = ImageDraw.Draw(im)
    d.text((24,13),title[:80],font=font(20),fill="#183d37")
    d.rectangle((x0,y0,x0+side,y0+side),fill="#e6eae5",outline="#a4b4a9")
    if raster:
        arr,rb = raster
        # Sample only inside the map frame. Affine transform keeps raster pixels
        # aligned with the vector outline, even on the close-up map.
        src=Image.fromarray(arr)
        sx,sy=src.width/(rb[2]-rb[0]),src.height/(rb[3]-rb[1])
        viewport=src.transform((side,side),Image.Transform.AFFINE,
            ((e-w)*sx/side,0,(w-rb[0])*sx,0,(n-s)*sy/side,(rb[3]-n)*sy),
            resample=Image.Resampling.NEAREST,fillcolor=(220,223,221))
        im.paste(viewport,(x0,y0)); d=ImageDraw.Draw(im)
    clip=box(w,s,e,n)
    def draw_geom(g,color,outline=False,line_width=3):
        g=g.intersection(clip)
        if g.is_empty: return
        if g.geom_type == "Polygon":
            coords=[xy(*p[:2]) for p in g.exterior.coords]
            if not outline:
                mask=Image.new("L",im.size); md=ImageDraw.Draw(mask);md.polygon(coords,fill=180)
                for ring in g.interiors: md.polygon([xy(*p[:2]) for p in ring.coords],fill=0)
                im.paste(color,(0,0,width,height),mask)
            else:
                d.line(coords,fill="#fff",width=6);d.line(coords,fill=color,width=3)
                for ring in g.interiors: d.line([xy(*p[:2]) for p in ring.coords],fill=color,width=3)
        elif g.geom_type in ("LineString","LinearRing"):
            d.line([xy(*p[:2]) for p in g.coords],fill=color,width=line_width)
        elif hasattr(g,"geoms"):
            for part in g.geoms: draw_geom(part,color,outline,line_width)
    for g,c in overlays: draw_geom(g,c)
    for g in neighbors: draw_geom(g.boundary,"#859790",line_width=1)
    if clip_to_parcel and parcel is not None:
        mask=Image.new("L",im.size); md=ImageDraw.Draw(mask)
        parts=[parcel] if parcel.geom_type=="Polygon" else list(parcel.geoms)
        for part in parts:
            md.polygon([xy(*p[:2]) for p in part.exterior.coords],fill=255)
            for ring in part.interiors: md.polygon([xy(*p[:2]) for p in ring.coords],fill=0)
        blank=Image.new("RGB",im.size,"#eef1ee")
        # Preserve title/legend outside the frame.
        frame=Image.new("L",im.size);ImageDraw.Draw(frame).rectangle((x0,y0,x0+side,y0+side),fill=255)
        from PIL import ImageChops
        im.paste(blank,(0,0),ImageChops.subtract(frame,mask));d=ImageDraw.Draw(im)
    if parcel is not None: draw_geom(parcel,parcel_color,True)
    for pt,color,label in points:
        px,py=xy(pt.x,pt.y)
        if x0+8<=px<=x0+side-8 and y0+8<=py<=y0+side-8:
            r=8 if label else 3
            d.ellipse((px-r,py-r,px+r,py+r),fill=color,outline="white")
            if label: d.text((px,py),label,font=font(12),fill="white",anchor="mm")
    if ref is not None:
        px,py=xy(ref.x,ref.y)
        if x0<=px<=x0+side and y0<=py<=y0+side: d.ellipse((px-5,py-5,px+5,py+5),fill="#173c4b",outline="white",width=2)
    d.rectangle((x0,y0,x0+side,y0+side),outline="#586b62")
    d.polygon([(x0+side-28,y0+8),(x0+side-38,y0+31),(x0+side-28,y0+25),(x0+side-18,y0+31)],fill="#183d37")
    d.text((x0+side-33,y0+33),"N",font=font(14),fill="#183d37")
    meters=Geod(ellps="WGS84").inv(w,center_y,e,center_y)[2]
    bar=max(1, next((b for b in (500,250,100,50,25,10,5,2,1) if b<=meters/3),1))
    bl=side*bar/meters
    d.line((x0,y0+side+20,x0+bl,y0+side+20),width=4,fill="#183d37")
    d.text((x0,y0+side+25),f"{bar} m · WGS84",font=font(13),fill="#183d37")
    d.text((540,49),"LEYENDA",font=font(14),fill="#183d37")
    entries=list(legend)+([("Lotes vecinos","#859790")] if neighbors else [])+([("Predio analizado",parcel_color)] if parcel is not None else [])+([("Punto del IRM","#173c4b")] if ref is not None else [])
    yy=80
    for lbl,c in entries[:12]:
        d.rectangle((540,yy,555,yy+15),fill=c)
        for line in textwrap.wrap(str(lbl),31)[:3]:
            d.text((565,yy),line,font=font(14),fill="#243b34");yy+=17
        yy+=12
        if yy>548: break
    d.text((540,560),"Mapa referencial",font=font(12),fill="#536c61")
    return png(im)


class CogReader(io.RawIOBase):
    """Small bounded HTTP range cache for public COGs. Never downloads full tiles."""
    BLOCK=512*1024
    def __init__(self,url,client,max_size=150_000_000):
        self.client=client;self.url=url;self.pos=0;self.cache=OrderedDict()
        r=client.get(url,headers={"Range":"bytes=0-0"})
        if r.status_code!=206: raise OSError("COG sin acceso por rango")
        self.size=int(r.headers["Content-Range"].split("/")[-1])
        if not 0<self.size<max_size: raise OSError("COG fuera de rango")
        self.blocks=0
    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos
    def seek(self,offset,whence=0):
        self.pos=(0 if whence==0 else self.pos if whence==1 else self.size)+offset
        if self.pos<0: raise OSError("Negative seek")
        return self.pos
    def read(self,n=-1):
        if n<0: n=self.size-self.pos
        n=min(n,max(0,self.size-self.pos))
        if n>8_000_000: raise OSError("Lectura COG demasiado grande")
        output=bytearray()
        while n>0:
            block=self.pos//self.BLOCK
            if block not in self.cache:
                self.blocks+=1
                if self.blocks>20: raise OSError("Límite de rangos COG")
                start=block*self.BLOCK;end=min(self.size-1,start+self.BLOCK-1)
                r=self.client.get(self.url,headers={"Range":f"bytes={start}-{end}"})
                if r.status_code!=206 or len(r.content)!=end-start+1: raise OSError("Rango COG inválido")
                self.cache[block]=r.content
                if len(self.cache)>10: self.cache.popitem(last=False)
            data=self.cache[block]; off=self.pos%self.BLOCK
            take=min(n,len(data)-off)
            output.extend(data[off:off+take]);self.pos+=take;n-=take
        return bytes(output)


IGM_DEM = "https://www.geoportaligm.gob.ec/dtm/ows"
IGM_DEM_LAYER = "igm__elevacion50k"
IGM_DEM_INFO = "https://www.datosabiertos.gob.ec/dataset/modelo-digital-del-terreno"


def read_igm_terrain(bounds):
    """Numeric official terrain cells, not pixels reverse-engineered from a WMS."""
    from rasterio.io import MemoryFile
    from rasterio.transform import array_bounds
    requested=transform(PROJECTION.transform,box(*bounds)).bounds
    w,s,e,n=requested
    if (e-w+120)*(n-s+120)/900>30000:raise ValueError("Área MDT demasiado grande")
    params=[("service","WCS"),("version","2.0.1"),("request","GetCoverage"),
            ("coverageId",IGM_DEM_LAYER),("format","image/tiff"),
            ("subset",f"E({w-60:.2f},{e+60:.2f})"),("subset",f"N({s-60:.2f},{n+60:.2f})")]
    content=bytearray()
    with httpx.Client(timeout=18,follow_redirects=False) as client:
        with client.stream("GET",IGM_DEM,params=params) as response:
            response.raise_for_status()
            if not response.headers.get("content-type","").startswith(("image/tiff","image/geotiff","application/octet-stream")):
                raise ValueError("El servicio IGM no devolvió un GeoTIFF numérico")
            for chunk in response.iter_bytes():
                content.extend(chunk)
                if len(content)>3_000_000:raise ValueError("Respuesta MDT demasiado extensa")
    with MemoryFile(bytes(content)) as mem, mem.open() as ds:
        if (ds.count!=1 or ds.crs is None or ds.crs.to_epsg()!=32717 or ds.width*ds.height>30000
                or min(ds.width,ds.height)<3 or ds.transform.b!=0 or ds.transform.d!=0
                or not math.isclose(ds.transform.a,30,abs_tol=.01) or not math.isclose(ds.transform.e,-30,abs_tol=.01)
                or ds.dtypes[0] not in ("float32","float64","int16","int32")):
            raise ValueError("Malla MDT IGM no concordante con la fuente publicada")
        z=ds.read(1,masked=True).astype(float).filled(np.nan)
        if not box(*array_bounds(*z.shape,ds.transform)).covers(box(*requested)):raise ValueError("Cobertura espacial MDT incompleta")
        z[(z<0)|(z>7000)]=np.nan
        return z,ds.transform,ds.crs


def read_copernicus_terrain(bounds):
    import rasterio
    from rasterio.windows import from_bounds, Window
    w,s,e,n=bounds
    lat,lon=math.floor(s),math.floor(w)
    if math.floor(n)!=lat or math.floor(e)!=lon:
        raise ValueError("El área cruza el límite de una tesela DEM")
    tile=f"Copernicus_DSM_COG_10_{'N' if lat>=0 else 'S'}{abs(lat):02}_00_{'E' if lon>=0 else 'W'}{abs(lon):03}_00_DEM"
    url=DEM_SOURCE+tile+"/"+tile+".tif"
    with httpx.Client(timeout=10,follow_redirects=False) as client:
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"):
            with rasterio.open(url,opener=lambda path,mode="rb": CogReader(url,client)) as ds:
                win=from_bounds(w,s,e,n,ds.transform)
                x,y=math.floor(win.col_off)-1,math.floor(win.row_off)-1
                win=Window(x,y,math.ceil(win.col_off+win.width)-x+1,
                           math.ceil(win.row_off+win.height)-y+1).intersection(Window(0,0,ds.width,ds.height))
                if win.width*win.height>30000 or min(win.width,win.height)<3:raise ValueError("Área DEM fuera de límites")
                return ds.read(1,window=win,masked=True).astype(float).filled(np.nan),ds.window_transform(win),ds.crs


def terrain_metrics(z,sl,mask):
    """Statistics for valid native cell centres; never interpolate sample counts."""
    valid=mask&np.isfinite(z)&np.isfinite(sl)
    count=int(valid.sum());coverage=count/max(1,int(mask.sum()))
    if count<3 or coverage<.75:return {"cells":count,"coverage_percent":round(coverage*100,1),"sufficient":False}
    values=sl[valid];elev=z[valid]
    classes=np.digitize(values,[5,15,30,45])
    return {"cells":count,"coverage_percent":round(coverage*100,1),"sufficient":True,
            "elevation_min_m":round(float(elev.min()),1),"elevation_max_m":round(float(elev.max()),1),
            "elevation_median_m":round(float(np.median(elev)),1),"relief_m":round(float(np.ptp(elev)),1),
            "slope_median_pct":round(float(np.median(values)),1),"slope_max_pct":round(float(values.max()),1),
            "slope_gt30_cell_pct":round(float(np.mean(values>=30)*100),1),
            "classes":[{"label":l,"percent":round(float(np.mean(classes==i)*100),1)} for i,l in enumerate(SLOPE_LABELS)]}


def terrain_grid_evidence(grid,parcel,ref):
    from rasterio.features import geometry_mask
    from pyproj import Transformer
    z,aff,crs=grid
    if min(z.shape)<3 or aff.b!=0 or aff.d!=0:raise ValueError("Malla no válida")
    convert=Transformer.from_crs("EPSG:4326",crs,always_xy=True).transform
    target=parcel if parcel is not None else ref
    utm=transform(PROJECTION.transform,target)
    buffer_utm=utm.buffer(500)
    buffer_wgs=transform(Transformer.from_crs(32717,4326,always_xy=True).transform,buffer_utm)
    def mask(g):
        return geometry_mask([mapping(transform(convert,g))],out_shape=z.shape,transform=aff,invert=True)
    regional_mask=mask(buffer_wgs)
    parcel_mask=mask(parcel) if parcel is not None else np.zeros(z.shape,dtype=bool)
    if crs.is_projected:
        dx,dy=abs(aff.a),abs(aff.e)
    else:
        cy=target.centroid.y;cx=target.centroid.x;geod=Geod(ellps="WGS84")
        dx=geod.inv(cx,cy,cx+abs(aff.a),cy)[2];dy=geod.inv(cx,cy,cx,cy+abs(aff.e))[2]
    gy,gx=np.gradient(z,dy,dx)
    sl=np.hypot(gx,gy)*100
    # A bare-terrain slope field is calculated on the original numeric grid.
    regional=terrain_metrics(z,sl,regional_mask)
    if not regional["sufficient"]:raise ValueError("Cobertura regional de elevación insuficiente")
    return {"z":z,"sl":sl,"aff":aff,"crs":crs,"dx":dx,"dy":dy,"parcel_mask":parcel_mask,
            "regional_mask":regional_mask,"region":regional,"parcel":terrain_metrics(z,sl,parcel_mask),
            "buffer":buffer_wgs,"point_grid":transform(convert,target.representative_point())}


def elevation_bands(evidence):
    """One rounded legend shared by independent raster sources; no datum harmonization."""
    values=[e["z"][np.isfinite(e["z"])] for e in evidence]
    lo=min(float(v.min()) for v in values);hi=max(float(v.max()) for v in values)
    step=next(v for v in (5,10,20,25,50,100,200,250,500,1000,2000) if math.ceil(hi/v)-math.floor(lo/v)<=8)
    low=math.floor(lo/step)*step; high=math.ceil(hi/step)*step
    if high<=low:high=low+step
    breaks=np.arange(low,high+step,step)
    palette=["#315b78","#6c9cac","#9bbc9b","#d0ce9a","#d7ad74","#b87951","#8b5850","#725078"]
    colors=[palette[int(i*(len(palette)-1)/max(1,len(breaks)-2))] for i in range(len(breaks)-1)]
    return breaks,colors


def terrain_map(e,bounds,parcel,ref,kind,breaks,colors,title):
    from rasterio.warp import reproject,Resampling
    from rasterio.transform import from_bounds
    vals=e["z"] if kind=="elevation" else e["sl"]
    n=180
    dst=np.full((n,n),np.nan,dtype=np.float32)
    reproject(vals.astype(np.float32),dst,src_transform=e["aff"],src_crs=e["crs"],src_nodata=np.nan,
              dst_transform=from_bounds(*bounds,n,n),dst_crs="EPSG:4326",dst_nodata=np.nan,resampling=Resampling.nearest)
    if kind=="elevation":
        classes=np.clip(np.digitize(np.nan_to_num(dst,nan=breaks[0]),breaks[1:-1]),0,len(colors)-1)
        legend=[(f"{a:g}–{b:g} m",color) for a,b,color in zip(breaks[:-1],breaks[1:],colors)]
    else:
        classes=np.digitize(np.nan_to_num(dst,nan=-1),[5,15,30,45]);colors=SLOPE_COLORS
        legend=list(zip(SLOPE_LABELS,colors))
    rgb=np.array([tuple(bytes.fromhex(c[1:])) for c in colors],dtype=np.uint8)[classes]
    rgb[~np.isfinite(dst)]=(220,223,221)
    return chart(bounds,parcel,ref,raster=(rgb,bounds),overlays=[(e["buffer"].boundary,"#f4f1e8")],
                 legend=legend+[("Buffer 500 m","#f4f1e8"),("Sin datos","#dcdfdd")],title=title)


def terrain_profile(e,label):
    """Two native-grid section lines through the representative parcel/IRM point."""
    z=e["z"];aff=e["aff"]
    col,row=(~aff)*(e["point_grid"].x,e["point_grid"].y)
    col=min(z.shape[1]-1,max(0,int(col)));row=min(z.shape[0]-1,max(0,int(row)))
    im=Image.new("RGB",(800,600),"#f5f7f5");d=ImageDraw.Draw(im)
    d.text((25,16),"Perfiles de elevación regional · "+label,font=font(20),fill="#183d37")
    d.text((25,45),"Celdas nativas; franja amarilla = centros de celda dentro del predio.",font=font(15),fill="#536c61")
    vals_all=np.concatenate([z[row,:],z[:,col]])
    finite=vals_all[np.isfinite(vals_all)]
    if finite.size<3:return None
    ymin=math.floor(float(finite.min())/25)*25;ymax=math.ceil(float(finite.max())/25)*25
    if ymax<=ymin:ymax=ymin+25
    step=max(25,math.ceil((ymax-ymin)/5/25)*25)
    for i,(vals,mask,spacing,title) in enumerate([(z[row,:],e["parcel_mask"][row,:],e["dx"],"Oeste → Este"),
                                                        (z[:,col][::-1],e["parcel_mask"][:,col][::-1],e["dy"],"Sur → Norte")]):
        x0,x1=80,770;y0=100+i*244;y1=y0+166
        d.text((25,y0-27),title,font=font(17),fill="#183d37")
        def px(k):return x0+(x1-x0)*(k+.5)/len(vals)
        def py(v):return y1-(v-ymin)/(ymax-ymin)*(y1-y0)
        for k,m in enumerate(mask):
            if m:d.rectangle((x0+(x1-x0)*k/len(vals),y0,x0+(x1-x0)*(k+1)/len(vals),y1),fill="#f1e4a8")
        for v in range(ymin,ymax+1,step):
            yy=py(v);d.line((x0,yy,x1,yy),fill="#c8d3cc");d.text((x0-8,yy),str(v),font=font(14),fill="#243b34",anchor="rm")
        prev=None
        for k,v in enumerate(vals):
            if not np.isfinite(v):prev=None;continue
            xy=(px(k),py(v))
            if prev:d.line((prev,xy),fill="#386e78",width=2)
            d.ellipse((xy[0]-2.5,xy[1]-2.5,xy[0]+2.5,xy[1]+2.5),fill="#265968");prev=xy
        d.rectangle((x0,y0,x1,y1),outline="#71887c")
        d.text((x0,y1+7),"0 m",font=font(13),fill="#536c61")
        d.text((x1,y1+7),f"{(len(vals)-1)*spacing:.0f} m",font=font(13),fill="#536c61",anchor="ra")
    d.text((25,585),"No es levantamiento topográfico; no representa niveles de cimentación.",font=font(13),fill="#536c61")
    return png(im)


def terrain_layers(bounds,parcel,ref):
    """Use the IGM cartographic DTM, with independent Copernicus DSM comparison or fallback."""
    bounds=square_bounds(bounds)
    definitions=[("IGM MDT 30 m",IGM_DEM_INFO,read_igm_terrain,"MDT cartográfico oficial IGM 1:50.000, píxel nativo de 30 m; WCS igm__elevacion50k. Fecha y datum vertical no verificados para el recorte."),
                 ("Copernicus DSM ~30 m",DEM_INFO,read_copernicus_terrain,"Copernicus GLO-30 DSM (~30 m): superficie que puede incluir edificios y vegetación.")]
    sources=[]
    for label,url,reader,note in definitions:
        try:
            e=terrain_grid_evidence(reader(bounds),parcel,ref)
            e.update(label=label,source=url,note=note)
            sources.append(e)
        except Exception:
            continue
    if not sources:
        return [unavailable("elevation","Elevación regional",IGM_DEM_INFO,"No se obtuvo modelo numérico válido."),unavailable("slope","Pendiente regional",DEM_INFO,"No se obtuvo modelo numérico válido.")]
    primary=sources[0]
    breaks,colors=elevation_bands(sources)
    rows=[{"label":e["label"],"source":e["source"],"note":e["note"],"parcel":e["parcel"],"region":e["region"]} for e in sources]
    detail="Vista regional con margen de 500 m; estadística por centros de celdas nativas dentro del buffer métrico de 500 m y del límite catastral (si existe). Sin interpolación para los cálculos. "+primary["note"]+" El posible datum vertical de ambas fuentes no se ha armonizado; no se restan sus cotas absolutas. Fuente de mayor resolución SIGTIERRAS/MDT municipal no verificada para este predio."
    pm,rm=primary["parcel"],primary["region"]
    result=[]
    for key,title in [("elevation","Elevación regional"),("slope","Pendiente regional")]:
        if key=="elevation":
            summary=f"{primary['label']}: entorno 500 m, cotas {rm['elevation_min_m']}–{rm['elevation_max_m']} m (desnivel {rm['relief_m']} m)."
            if pm["sufficient"]:summary+=f" Predio: {pm['elevation_min_m']}–{pm['elevation_max_m']} m; desnivel {pm['relief_m']} m ({pm['cells']} celdas)."
        else:
            summary=f"{primary['label']}: mediana de pendiente regional {rm['slope_median_pct']}% ({rm['cells']} celdas)."
            if pm["sufficient"]:summary+=f" Predio: {pm['slope_median_pct']}% mediana, {pm['slope_gt30_cell_pct']}% de celdas ≥30% ({pm['cells']} celdas)."
        if not pm["sufficient"]:summary+=" Sin suficientes celdas prediales válidas."
        metrics={**pm,"regional":rm,"sources":rows,"source_label":primary["label"],"buffer_m":500}
        if key=="elevation":
            metrics.pop("classes",None)
        obj={"key":key,"title":title,"status":"available","summary":summary,"metrics":metrics,"source":primary["source"],
             "detail":detail,"image":terrain_map(primary,bounds,parcel,ref,key,breaks,colors,title+" · "+primary["label"])}
        if len(sources)>1:
            second=sources[1];obj["comparison_image"]=terrain_map(second,bounds,parcel,ref,key,breaks,colors,title+" · "+second["label"])
            obj["comparison_source"]=second["source"];obj["comparison_label"]=second["label"];obj["comparison_detail"]=second["note"]
        if key=="elevation":obj["profile_image"]=terrain_profile(primary,primary["label"])
        result.append(obj)
    return result


def subgrade_screening(layers,parcel):
    indexed={l["key"]:l for l in layers}
    m=indexed.get("elevation",{}).get("metrics",{})
    r=indexed.get("slope",{}).get("metrics",{})
    # No assumed safe depth or gross underground area is inferred from a DEM.
    base="No se puede establecer profundidad máxima, número de niveles ni superficie subterránea autorizable mediante un MDT/DSM. No se conoce la rasante vial o el suelo de cimentación en el predio."
    if parcel is not None and m.get("sufficient") and r.get("sufficient"):
        summary=f"Desnivel predial modelado: {m['relief_m']} m; pendiente mediana {r['slope_median_pct']}% ({m['cells']} celdas)."
        detail="Comparar secciones de una implantación escalonada y alternativas de acceso desde rasante vial inferior/superior; el relieve no equivale a profundidad de excavación ni a número de sótanos. "+base
    else:
        summary="Sin evidencia topográfica predial suficiente para comparar implantaciones."
        detail=base
    detail+=" Para estimar capacidad subterránea: levantamiento de rasantes y terreno, huella y cotas de proyecto, normativa IRM/PUGS, estudios geotécnicos e hidrogeológicos, estabilidad, muros y accesibilidad. No extrapolar el SPT histórico cercano."
    return {"key":"subgrade","title":"Prefactibilidad de niveles bajo rasante","status":"review","summary":summary,"detail":detail,
            "metrics":{"maximum_depth_m":None,"underground_floors":None,"underground_area_m2":None},
            "source":m.get("sources",[{}])[0].get("source",IGM_DEM_INFO) if m.get("sources") else IGM_DEM_INFO}

def sentinel_asset(item, key):
    """Never fetch an arbitrary STAC URL; only the public Sentinel COG bucket."""
    href=item["assets"][key]["href"]
    u=urlparse(href)
    if u.scheme!="https" or u.netloc!="sentinel-cogs.s3.us-west-2.amazonaws.com" or not u.path.startswith("/sentinel-s2-l2a-cogs/") or not u.path.endswith(".tif") or u.query or u.fragment:
        raise ValueError("Activo Sentinel no permitido")
    return href


def satellite_window(client, url, bounds, size, bands):
    """Read the small source window only; reproject to the exact WGS84 extent."""
    import rasterio
    from rasterio.warp import transform_bounds, reproject, Resampling
    from rasterio.windows import from_bounds, Window
    from rasterio.transform import from_bounds as grid
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"):
        with rasterio.open(url,opener=lambda path,mode="rb": CogReader(url,client,1_000_000_000)) as ds:
            if ds.crs is None or ds.count<len(bands): raise ValueError("Imagen sin referencia válida")
            win=from_bounds(*transform_bounds("EPSG:4326",ds.crs,*bounds),ds.transform)
            x,y=math.floor(win.col_off),math.floor(win.row_off)
            win=Window(x,y,math.ceil(win.col_off+win.width)-x,math.ceil(win.row_off+win.height)-y)
            if win.width*win.height>250_000: raise ValueError("Ventana satelital demasiado extensa")
            win=win.intersection(Window(0,0,ds.width,ds.height))
            source=ds.read(bands,window=win)
            destination=np.zeros((len(bands),size,size),dtype=np.uint8)
            for i in range(len(bands)):
                reproject(source[i],destination[i],src_transform=ds.window_transform(win),src_crs=ds.crs,
                          dst_transform=grid(*bounds,size,size),dst_crs="EPSG:4326",
                          resampling=Resampling.nearest,src_nodata=0,dst_nodata=0)
            return destination


def satellite_imagery(bounds, parcel, ref):
    """Query recent public L2A imagery on demand; validate locally using SCL."""
    from rasterio.features import geometry_mask
    from rasterio.transform import from_bounds as grid
    target=parcel if parcel is not None else ref.buffer(.0002)
    now=datetime.now(timezone.utc)
    bounds=square_bounds(bounds)
    query_bbox=bounds
    # 180 days, bounded number of scenes. Prefer a recent usable observation.
    time_range=f"{(now-timedelta(days=180)).date()}T00:00:00Z/{now.date()}T23:59:59Z"
    with httpx.Client(timeout=10,follow_redirects=False) as client:
        with client.stream("GET",STAC,params={"collections":"sentinel-2-l2a","bbox":",".join(map(str,query_bbox)),
                            "datetime":time_range,"limit":100}) as response:
            response.raise_for_status()
            content=bytearray()
            for chunk in response.iter_bytes():
                content.extend(chunk)
                if len(content)>3_000_000: raise ValueError("Catálogo satelital demasiado extenso")
        import json
        items=json.loads(content).get("features",[])
        items=[f for f in items if f.get("collection")=="sentinel-2-l2a" and f.get("geometry") and shape(f["geometry"]).covers(box(*bounds))]
        latest=sorted(items,key=lambda f:f["properties"].get("datetime",""),reverse=True)
        cloudy=sorted(items,key=lambda f:f["properties"].get("eo:cloud_cover",100))
        choices=list({f["id"]:f for f in latest[:2]+cloudy[:5]}.values())
        # Actual size approximates native 10m resolution. Reprojection is nearest
        # neighbour; do not invent detail or fill obscured pixels.
        size=max(20,min(300,math.ceil(max(bounds[2]-bounds[0],bounds[3]-bounds[1])*111320/10)))
        mask=geometry_mask([mapping(target)],out_shape=(size,size),transform=grid(*bounds,size,size),invert=True)
        if not mask.any(): raise ValueError("Predio menor que la resolución de la imagen")
        for item in choices:
            try:
                scl=satellite_window(client,sentinel_asset(item,"scl"),bounds,size,[1])[0]
                valid=np.isin(scl,[4,5,6])
                if np.mean(valid[mask])<.8 or np.mean(valid)<.65: continue
                rgb=satellite_window(client,sentinel_asset(item,"visual"),bounds,size,[1,2,3]).transpose(1,2,0)
                valid &= np.any(rgb!=0,axis=2)
                coverage=float(np.mean(valid[mask]))
                if coverage<.8 or np.mean(valid)<.65: continue
                rgb[~valid]=(181,184,185)
                date=item["properties"]["datetime"][:10]
                legend=[("RGB · Sentinel-2","#42664a"),("Nube/sombra/sin dato","#b5b8b9")]
                im=chart(bounds,parcel,ref,raster=(rgb,bounds),legend=legend,title="Entorno satelital RGB · "+date,parcel_color="#ffce32")
                clipped=chart(bbox_for(parcel,30),parcel,None,raster=(rgb,bounds),legend=legend,title="Imagen RGB · recorte catastral",clip_to_parcel=True) if parcel is not None else None
                return {"key":"imagery","title":"Imagen satelital en color real","status":"available",
                        "summary":f"Captura {date} · {coverage*100:.0f}% de píxeles útiles en {'el predio' if parcel is not None else 'el entorno del punto'}; {np.mean(valid)*100:.0f}% en la vista regional.",
                        "source":SENTINEL_INFO,"detail":"Datos modificados de Copernicus Sentinel-2 L2A (10 m RGB; clasificación de escena 20 m). Consulta bajo demanda, no imagen en directo. Gris: nube, sombra, clasificación no aceptada o sin dato. Vista contextual con margen aproximado de 500 m; no es ortofoto ni permite identificar linderos físicos.",
                        "metrics":{"acquisition_date":date,"scene_id":item["id"],"valid_sample_percent":round(coverage*100,1),"resolution_m":10,"context_margin_m":500,"context_valid_percent":round(float(np.mean(valid))*100,1)},
                        "image":im,"parcel_image":clipped}
            except (httpx.HTTPError,OSError,ValueError,KeyError,TypeError,RuntimeError):
                continue
    raise ValueError("Sin escena Sentinel-2 utilizable en la búsqueda acotada.")


def orthophoto(parcel,ref):
    """Official IGM WMS 2023, verified Quito coverage. Never substitute unrelated imagery."""
    from rasterio.features import geometry_mask
    from rasterio.transform import from_bounds as grid
    target=parcel if parcel is not None else ref.buffer(.0002)
    bounds=tuple(round(v,6) for v in square_bounds(bbox_for(target,120)))
    if not box(*IGM_ORTHO_BOUNDS).covers(box(*bounds)):
        raise ValueError("Fuera de la extensión publicada de la ortofoto Quito 2023.")
    width_m=Geod(ellps="WGS84").inv(bounds[0],(bounds[1]+bounds[3])/2,bounds[2],(bounds[1]+bounds[3])/2)[2]
    # IGM WMS rejects some very fine output grids; request ~0.7 m or coarser.
    size=max(200,min(900,int(width_m/.70)))
    params={"SERVICE":"WMS","VERSION":"1.1.1","REQUEST":"GetMap","LAYERS":IGM_ORTHO_LAYER,
        "STYLES":"","SRS":"EPSG:4326","BBOX":",".join(map(str,bounds)),"WIDTH":size,"HEIGHT":size,"FORMAT":"image/png","TRANSPARENT":"TRUE"}
    with httpx.Client(timeout=18,follow_redirects=False) as client:
        with client.stream("GET",IGM_ORTHO,params=params) as response:
            response.raise_for_status()
            if not response.headers.get("content-type","").startswith("image/png"):raise ValueError("Respuesta WMS no es PNG")
            content=bytearray()
            for chunk in response.iter_bytes():
                content.extend(chunk)
                if len(content)>6_000_000:raise ValueError("Ortofoto demasiado extensa")
    with Image.open(io.BytesIO(content)) as im:
        if im.size!=(size,size):raise ValueError("Dimensión WMS inesperada")
        rgba=np.array(im.convert("RGBA"))
    valid=rgba[:,:,3]>0
    # WMS may encode nodata as solid black rather than transparent.
    valid &= np.any(rgba[:,:,:3]!=0,axis=2)
    mask=geometry_mask([mapping(target)],out_shape=(size,size),transform=grid(*bounds,size,size),invert=True)
    if not mask.any() or np.mean(valid[mask])<.9 or np.mean(valid)<.75:raise ValueError("Cobertura de ortofoto insuficiente")
    rgb=rgba[:,:,:3].copy();rgb[~valid]=(181,184,185)
    effective=width_m/size
    return {"key":"orthophoto","title":"Ortofotografía aérea IGM de alta resolución","status":"available","source":IGM_ORTHO,
        "summary":f"Captura 12/06/2023 · resolución de origen 0,30 m; píxel solicitado al WMS ~{effective:.2f} m. Entorno cercano del predio.",
        "detail":"Instituto Geográfico Militar del Ecuador (IGM), ortofoto Quito 2023, sensor Ultracam Eagle Mark-3; capa "+IGM_ORTHO_LAYER+". Fuente WMS pública, GetCapabilities declara sin tasas ni restricciones de acceso. Imagen histórica, no en vivo; no confirma construcciones actuales ni linderos físicos. Gris: sin datos. Margen aproximado de 120 m.",
        "metrics":{"acquisition_date":"2023-06-12","source_resolution_m":.3,"requested_pixel_m":round(effective,2),"context_margin_m":120,"valid_sample_percent":round(float(np.mean(valid[mask]))*100,1)},
        "image":chart(bounds,parcel,ref,raster=(rgb,bounds),legend=[("Ortofoto IGM · 2023","#42664a"),("Sin datos","#b5b8b9")],title="Ortofotografía aérea IGM · 2023-06-12",parcel_color="#ffce32")}


LAYERS = [
    ("geology","Formación geológica cartografiada",IIGE_GENERAL,"ENT_GEOL,LIT,LITOLOGIA,COD_OK","ENT_GEOL","polygon"),
    ("geology_detail","Unidad geológica 1:100.000",IIGE+"8","nug,lit,cod,epa","nug","polygon"),
    ("deposits","Depósitos superficiales",IIGE+"4","tds,tds_ind,epa","tds","polygon"),
    ("faults","Fallas geológicas",IIGE+"1","nam,tfll","tfll","line"),
    ("landslide","Susceptibilidad a movimientos en masa",PUGS+"18","nvl_dazmm,descripcio","nvl_dazmm","polygon"),
    ("flood","Susceptibilidad a inundaciones",PUGS+"19","nvl_dazin,descripcio","nvl_dazin","polygon"),
    ("subsidence","Susceptibilidad a subsidencia",PUGS+"20","susc_rel,descripcio","susc_rel","polygon"),
    ("volcanic","Amenaza de flujos volcánicos",PUGS+"22","nvl_dazvo,nam","nvl_dazvo","polygon"),
    ("ashfall","Amenaza de caída de ceniza",PUGS+"23","nvl_az,nam","nvl_az","polygon"),
    ("water","Red hídrica",PUGS+"11","nam,descripcio","nam","line"),
    ("ravine","Quebrada viva",PUGS+"14","descripcio","descripcio","polygon"),
    ("road_main","Vías principales existentes",PUGS+"68","nam,catg_via","nam","line"),
    ("road_local","Vías locales",PUGS+"71","nam,catg_via","nam","line"),
    ("road_projected","Vías principales proyectadas",PUGS+"69","nam,catg_via","nam","line"),
    ("road_approved","Trazado vial aprobado",PUGS+"70","nam,catg_via","nam","line"),
]


def unavailable(key,title,source,detail="No fue posible obtener evidencia válida en esta consulta."):
    return {"key":key,"title":title,"source":source,"status":"unavailable","summary":detail,"detail":"No equivale a ausencia de riesgo, restricción o recurso."}


async def layer_result(client, layer, bounds, parcel, ref, sem):
    key,title,url,fields,label,kind=layer
    try:
        async with sem:
            features=await query(client,url,{"where":"1=1","geometry":",".join(map(str,bounds)),"geometryType":"esriGeometryEnvelope","inSR":4326,"outSR":4326,
                "spatialRel":"esriSpatialRelIntersects","outFields":fields,"returnGeometry":"true","f":"geojson","resultRecordCount":150})
        target=project_polygon(parcel) if parcel is not None else transform(PROJECTION.transform,ref)
        categories={}; overlays=[]; hits=[]; distances=[]; overlaps={}; repaired=0
        clip=box(*bounds)
        for f in features:
            g=shape(f["geometry"])
            if g.is_empty: continue
            if not g.is_valid:
                # Source hazard polygons occasionally self-touch. Repair only for
                # preliminary overlay, flag it explicitly; never repair the parcel.
                g=make_valid(g);repaired+=1
                if g.is_empty or not g.is_valid: raise ValueError("Geometría de capa inválida")
            p=f.get("properties") or {}
            name=str(p.get(label) or "Sin clasificación publicada")[:160]
            legend_name=title if kind=="line" else name
            if legend_name not in categories: categories[legend_name]=HAZARD_COLORS.get(name.lower(),PALETTE[len(categories)%len(PALETTE)]) if key in ("landslide","flood","subsidence","volcanic","ashfall") else "#397fa2" if kind=="line" else PALETTE[len(categories)%len(PALETTE)]
            color=categories[legend_name]
            g=g.intersection(clip)
            if g.is_empty: continue
            overlays.append((g,color))
            proj=transform(PROJECTION.transform,g)
            distance=target.distance(proj)
            distances.append((distance,name))
            if kind=="polygon" and target.intersects(proj):
                overlap=target.intersection(proj).area if parcel is not None else None
                if overlap is None or overlap>0:
                    entry=overlaps.setdefault(name,{"geoms":[],"attributes":{k:str(p[k])[:250] for k in fields.split(",") if p.get(k) not in (None,"")}})
                    if overlap is not None: entry["geoms"].append(target.intersection(proj))
        for name,entry in overlaps.items():
            hits.append({"class":name,"area_percent":round(100*unary_union(entry["geoms"]).area/target.area,1) if entry["geoms"] else None,"attributes":entry["attributes"]})
        if kind=="polygon":
            summary="; ".join(dict.fromkeys(h["class"] for h in hits)) if hits else "Sin intersección detectada en las entidades devueltas."
            if hits and parcel is not None: summary += " (ver cobertura por clase; las clases pueden superponerse)."
        else:
            summary=f"Distancia mínima cartográfica {'al límite del predio' if parcel is not None else 'al punto'}: {min(distances)[0]:.1f} m ({min(distances)[1]})." if distances else "Sin entidad devuelta en el entorno consultado."
        m={"hits":hits[:20],"features_returned":len(features),"source_geometries_repaired":repaired}
        if distances: m.update(nearest_m=round(min(distances)[0],1),nearest_class=min(distances)[1])
        detail=("IIGE, geología general; escala y fecha específica no confirmadas. Unidad cartografiada, no sondeos ni estratigrafía del subsuelo." if url == IIGE_GENERAL else "IIGE, cartografía geológica 1:100.000; unidad cartografiada, no sondeos ni estratigrafía del subsuelo." if url.startswith(IIGE) else
                "GeoQuito PUGS 2024; referencia cartográfica. No prueba cobertura completa, seguridad, derecho de vía, acceso legal ni autorización.")
        if repaired: detail += f" {repaired} geometrías de fuente con autointersecciones se repararon para la visualización y cálculo preliminar; revisar contra cartografía oficial."
        im=chart(bounds,parcel,ref,overlays=overlays,legend=[(k,v) for k,v in categories.items()],title=title) if features else None
        clipped=chart(bbox_for(parcel,30),parcel,None,overlays=overlays,legend=list(categories.items()),title=title+" · recorte",clip_to_parcel=True) if kind=="polygon" and parcel is not None and hits else None
        return {"key":key,"title":title,"status":"available" if features else "no_features","summary":summary,"metrics":m,"detail":detail,"source":url,"image":im,"parcel_image":clipped}
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, GEOSException):
        return unavailable(key,title,url)

def atlas_background(bounds):
    """Historical regional context from the same verified IGM WMS. No inferred current structures."""
    if not box(*IGM_ORTHO_BOUNDS).covers(box(*bounds)):return None
    size=720
    params={"SERVICE":"WMS","VERSION":"1.1.1","REQUEST":"GetMap","LAYERS":IGM_ORTHO_LAYER,"STYLES":"","SRS":"EPSG:4326",
            "BBOX":",".join(map(str,bounds)),"WIDTH":size,"HEIGHT":size,"FORMAT":"image/png","TRANSPARENT":"TRUE"}
    try:
        with httpx.Client(timeout=12,follow_redirects=False) as c:
            with c.stream("GET",IGM_ORTHO,params=params) as r:
                r.raise_for_status()
                if not r.headers.get("content-type","").startswith("image/png"):return None
                content=bytearray()
                for chunk in r.iter_bytes():
                    content.extend(chunk)
                    if len(content)>5_000_000:return None
        with Image.open(io.BytesIO(content)) as im:
            if im.size!=(size,size):return None
            rgba=np.asarray(im.convert("RGBA"))
        valid=(rgba[:,:,3]>0)&np.any(rgba[:,:,:3]!=0,axis=2)
        if np.mean(valid)<.9:return None
        rgb=rgba[:,:,:3].copy();rgb[~valid]=(181,184,185)
        # Moderate desaturation for legible labels, no change to locations.
        gray=np.mean(rgb,axis=2,keepdims=True)
        rgb=np.uint8(rgb*.6+gray*.2+255*.2)
        return rgb,bounds
    except (httpx.HTTPError,OSError,ValueError):return None


async def atlas_precedents(client,parcel,ref,irm):
    point=ref if ref is not None else parcel.representative_point() if parcel is not None else None
    if point is None:return unavailable("atlas_precedents","Referentes inmobiliarios · Atlas Quito",ATLAS,"No hay punto de referencia.")
    try:
        catalog,evidence,docs,origin=await load_atlas(client)
        m=neighborhood({"lat":point.y,"lon":point.x},catalog,evidence,docs,irm.get("floors"),irm.get("sector"))
        m["origin"]=origin
        base=m["basic_floors"]
        m["atlas_url"]=atlas_link(point,base)
        detail=("Radios acumulativos desde el punto de referencia del IRM (no distancias al lindero). "+origin+" · revisión de fuentes "+str(m["reviewed_date"] or "sin fecha")+
                ". Registros de catálogo pueden representar unidades o fases repetidas; no son conteos de edificios. Las ubicaciones VIS/VIP son aproximadas; el PUGS en el punto no certifica zonificación predial, licencia ni derechos transferibles. Estado de obra, pisos sobre/bajo rasante y conteos requieren evidencia por torre. No se ha inspeccionado la obra.")
        if not m["catalog_available"]:detail+=" Catálogo de registros no disponible; solo referentes revisados."
        if not m["benchmark_available"]:detail+=" Datos adicionales de benchmarking arquitectónico no disponibles."
        higher=m["rings"][-1]["higher"]
        summary=f"{len(m['reviewed'])} referentes revisados dentro de 5 km; "+(f"{higher} con más niveles reportados que los {base:g} pisos básicos del IRM." if higher is not None else "sin dato básico de pisos comparable.")
        radii=(5000,2000)
        bounds_by_radius={r:square_bounds(bbox_for(point,r*1.07)) for r in radii}
        backgrounds=await asyncio.gather(*(asyncio.to_thread(atlas_background,bounds_by_radius[r]) for r in radii))
        background_by_radius=dict(zip(radii,backgrounds))
        m["background_note"]="Cartografía base: ortofoto histórica IGM 12/06/2023 (cuando disponible); no prueba el estado actual de obra." if any(x is not None for x in backgrounds) else "Sin ortofoto regional válida; mapa de puntos y radios."
        detail+=" "+m["background_note"]
        def render(radius):
            utm=transform(PROJECTION.transform,point)
            reverse=Transformer.from_crs(32717,4326,always_xy=True).transform
            raster=background_by_radius[radius]
            ring_color="#eaf5f2" if raster is not None else "#547888"
            rings=[(transform(reverse,utm.buffer(r)).boundary,ring_color) for r in (500,2000,5000) if r<=radius]
            dots=[(Point(p["lon"],p["lat"]),"#9aa49c",None) for p in m["candidates"] if p["distance_m"]<=radius]
            dots.extend((Point(p["lon"],p["lat"]),"#b85b35" if base is not None and p["levels"] is not None and p["levels"]>base else "#28806d",p["map_label"]) for p in m["reviewed"] if p["distance_m"]<=radius)
            return chart(bounds_by_radius[radius],parcel,point,overlays=rings,points=dots,raster=raster,parcel_color="#ffce32" if raster is not None else "#143b4b",
                         legend=[("Más pisos reportados","#b85b35"),("Otros referentes","#28806d"),("Registros candidatos","#9aa49c"),("Radios de consulta",ring_color)]+([("Ortofoto IGM 2023","#a6ad99")] if raster is not None else [])+[("Puntos aproximados","#73887a")],
                         title=f"Referentes Atlas Quito · {radius/1000:g} km")
        return {"key":"atlas_precedents","title":"Referentes inmobiliarios · Atlas Quito","status":"available" if m["reviewed"] else "no_features","summary":summary,
                "source":ATLAS+"entorno.html","detail":detail,"metrics":m,"image":render(5000),"context_image":render(2000)}
    except (ValueError,TypeError,KeyError,OSError,httpx.HTTPError,GEOSException):
        return unavailable("atlas_precedents","Referentes inmobiliarios · Atlas Quito",ATLAS,"No se obtuvo evidencia válida de Atlas; no significa ausencia de proyectos.")


def recommendations(irm, layers, project, parcel):
    indexed={l["key"]:l for l in layers}
    rec=[]
    if irm.get("flags"):
        rec.append({"level":"required","title":"Resolver condicionantes del IRM","text":" ".join(irm["flags"])+" No avanzar a licenciamiento sin revisar estas condiciones con el municipio."})
    if not parcel:
        rec.append({"level":"required","title":"Confirmar el predio","text":"Obtener un límite catastral y levantamiento concordantes; el punto del IRM no define superficie."})
    land=irm.get("land_use") or ""
    if "Residencial" in land and project in ("apartments","housing"):
        rec.append({"level":"potential","title":"Explorar un anteproyecto residencial","text":"El uso residencial declarado permite evaluar la tipología conceptualmente. Verificar usos específicos, unidades, cesiones, estacionamientos, servicios y restricciones; no es confirmación de compatibilidad."})
    else:
        rec.append({"level":"review","title":"Verificar compatibilidad urbanística","text":"Confirmar que la tipología, intensidad y uso propuesto estén expresamente permitidos en el IRM y el PUGS vigentes."})
    slope=indexed.get("slope",{}).get("metrics",{})
    if slope.get("sufficient",slope.get("cells",0)>=3):
        if slope.get("slope_gt30_cell_pct",0)>25:
            rec.append({"level":"review","title":"Estudiar implantación adaptada a ladera","text":"Una proporción importante de las celdas del modelo presenta pendiente ≥30%. Comparar alternativas escalonadas y evitar decidir cortes, rellenos o muros sin topografía y estudio geotécnico."})
        else:
            rec.append({"level":"review","title":"Comparar alternativas de implantación","text":"Usar el mapa indicativo de pendiente para orientar el levantamiento y estudiar distribución de bloques, circulación y drenaje. El modelo de elevación no prueba terreno plano ni estabilidad."})
    else:
        rec.append({"level":"required","title":"Obtener topografía detallada","text":"No hay suficientes datos de pendiente predial. Solicitar MDT de mayor resolución y levantamiento antes de fijar la implantación."})
    for k in ("landslide","flood","subsidence","volcanic","ashfall"):
        l=indexed.get(k,{})
        hits=l.get("metrics",{}).get("hits",[])
        if hits:
            rec.append({"level":"review","title":l["title"],"text":"Clases cartografiadas en el predio o punto: "+", ".join(dict.fromkeys(h["class"] for h in hits))+". Contrastar con gestión de riesgos; no constituye clasificación geotécnica."})
    geology=indexed.get("geology",{}).get("metrics",{}).get("hits",[])
    if geology:
        rec.append({"level":"review","title":"Formación geológica cartografiada","text":"Unidad reportada: "+", ".join(dict.fromkeys(h["class"] for h in geology))+". Los atributos litológicos orientan la campaña geotécnica; no determinan profundidad ni tipo de cimentación."})
    subsurface=indexed.get("subsurface",{}).get("metrics",{})
    if subsurface.get("location_count"):
        rec.append({"level":"review","title":"Evidencia histórica del subsuelo","text":f"Se encontraron {subsurface['location_count']} ubicaciones geotécnicas dentro de 2 km. Usar los perfiles y ensayos cercanos para planificar la investigación del terreno, nunca para asignar parámetros al predio."})
    if indexed.get("atlas_precedents",{}).get("metrics"):
        rec.append({"level":"review","title":"Precedentes de altura y mercado",
                    "text":"Comparar referentes documentados de Atlas y su PUGS de referencia. Un edificio cercano no otorga derechos a este predio. Revisar IRM, permisos por torre, posibles planes parciales y redistribución de COS con el municipio; no incorporar pisos adicionales a la proyección de inversión sin confirmación."})
    if indexed.get("subgrade"):
        rec.append({"level":"review","title":"Niveles bajo rasante","text":"Contrastar el desnivel y los perfiles regionales con una sección de proyecto y las cotas reales de las vías. No inferir profundidad, número de sótanos ni capacidad subterránea a partir del relieve."})
    rec.append({"level":"required","title":"Cimentación, excavaciones y agua subterránea","text":"Antes de decidir cimentaciones, sótanos, muros o excavaciones, solicitar estudio geotécnico específico: sondeos, ensayos de resistencia, estratigrafía, profundidad a roca, aguas subterráneas, estabilidad y asentamientos. No se ha medido humedad actual ni capacidad portante del predio."})
    rec.append({"level":"review","title":"Accesos, servicios y costos","text":"Confirmar accesos vehiculares reales y derechos de vía, capacidad de agua, alcantarillado, energía y costos de urbanización antes de comprometer inversión."})
    return rec


async def analyze(irm,project):
    if project not in PROJECT_TYPES: raise ValueError("Tipología de proyecto no válida")
    ref=geographic(irm)
    async with httpx.AsyncClient(timeout=18,limits=httpx.Limits(max_connections=5,max_keepalive_connections=4),follow_redirects=False) as client:
        parcel,note=await retrieve_parcel(client,irm,ref)
        target=parcel if parcel is not None else ref
        if target is None:
            layers=[unavailable("orthophoto","Ortofotografía aérea IGM de alta resolución",IGM_ORTHO,"No hay localización suficiente."),unavailable("imagery","Imagen satelital en color real",SENTINEL_INFO,"No hay localización suficiente."),unavailable("elevation","Elevación regional",IGM_DEM_INFO,"No hay localización suficiente."),unavailable("slope","Pendiente regional",DEM_INFO,"No hay localización suficiente.")]+[unavailable(k,t,u,"No hay localización suficiente.") for k,t,u,*_ in LAYERS]
        else:
            bounds=bbox_for(target)
            sem=asyncio.Semaphore(4)
            async def topography():
                try:
                    return await asyncio.to_thread(terrain_layers,bbox_for(target,500),parcel,ref)
                except Exception:
                    return [unavailable("elevation","Elevación regional",IGM_DEM_INFO),unavailable("slope","Pendiente regional",DEM_INFO)]
            async def imagery():
                try:
                    return await asyncio.to_thread(satellite_imagery,bbox_for(target,500),parcel,ref)
                except Exception:
                    return unavailable("imagery","Imagen satelital en color real",SENTINEL_INFO,"No se obtuvo una escena utilizable en la búsqueda reciente. No se sustituye por una imagen simulada.")
            async def ortho():
                try:return await asyncio.to_thread(orthophoto,parcel,ref)
                except Exception:return unavailable("orthophoto","Ortofotografía aérea IGM de alta resolución",IGM_ORTHO,"Sin cobertura de ortofoto IGM 2023 válida para esta ubicación; usar contexto Sentinel-2 y visor externo.")
            layers=await asyncio.gather(imagery(),ortho(),topography(),cadastre_context(client,parcel,ref,irm["predio"]),atlas_precedents(client,parcel,ref,irm),*(layer_result(client,l,bounds,parcel,ref,sem) for l in LAYERS))
            layers=[*layers[:2],*layers[2],*layers[3:]]
    layers=list(layers)
    if target is None:
        layers.append(unavailable("cadastre_context","Entorno catastral",CADASTRE))
        layers.append(unavailable("atlas_precedents","Referentes inmobiliarios · Atlas Quito",ATLAS,"No hay punto de referencia."))
    try:layers.append(await asyncio.to_thread(geotech_context,parcel,ref))
    except (OSError,ValueError,KeyError,TypeError,GEOSException):layers.append(unavailable("subsurface","Evidencia geotécnica del subsuelo",GEOTECH_SOURCE))
    layers.insert(next((i+1 for i,l in enumerate(layers) if l["key"]=="slope"),len(layers)),subgrade_screening(layers,parcel))
    layers.append(unavailable("moisture","Humedad del suelo y nivel freático","https://nsidc.org/data/spl3smp_e/versions/6","No medidos. No se usa un producto satelital regional como dato predial."))
    caps={}
    if irm.get("area") and isinstance(irm.get("cos_pb"),(int,float)) and 0<=irm["cos_pb"]<=100:
        caps["footprint_m2"]=round(irm["area"]*irm["cos_pb"]/100,2)
    if irm.get("area") and isinstance(irm.get("cos_total"),(int,float)) and 0<=irm["cos_total"]<=2000:
        caps["total_m2"]=round(irm["area"]*irm["cos_total"]/100,2)
    result={"irm":irm,"project":PROJECT_TYPES[project],"generated_at":datetime.now(timezone.utc).isoformat(),
            "satellite_url":satellite_link(target) if target is not None else None,
            "reference":{"longitude":ref.x,"latitude":ref.y} if ref is not None else None,
            "parcel":{"geometry":parcel.__geo_interface__ if parcel is not None else None,
                      "area_m2":round(project_polygon(parcel).area,1) if parcel is not None else None,"source":CADASTRE,"note":note},
            "capacity":caps,"layers":layers,"recommendations":recommendations(irm,layers,project,parcel is not None),
            "conclusion":"Estudio preliminar condicionado. No es una certificación de factibilidad urbana, geotécnica, económica ni un permiso de construcción.",
            "map":next((l.get("image") for l in layers if l["key"]=="cadastre_context"),None) or (chart(bbox_for(target),parcel,ref,title="Ubicación y límite catastral") if target is not None else None)}
    result["pdf"]=base64.b64encode(await asyncio.to_thread(report_pdf,result)).decode("ascii")
    return result


def report_pdf(result):
    """Multi-page PDF with data maps, provenance, limitations and recommendations."""
    doc=fitz.open(); page=None; y=0
    def new(title):
        nonlocal page,y
        page=doc.new_page(width=595,height=842)
        page.draw_rect(fitz.Rect(0,0,595,74),color=None,fill=(.07,.23,.22))
        page.insert_text((38,30),"PredioAI  |  ANÁLISIS TERRITORIAL",fontsize=10,color=(1,1,1))
        page.insert_text((38,55),title,fontsize=18,color=(1,1,1))
        page.insert_text((38,816),f"Evaluación preliminar  •  Predio {result['irm']['predio']}  |  {len(doc)}",fontsize=9,color=(.35,.42,.39))
        y=92
    def text(value,size=11,bold=False):
        nonlocal y
        value=str(value).replace("≥",">=").replace("≤","<=").replace("–","-").replace("—","-")
        for line in textwrap.wrap(value,width=95 if size==10 else 83 if size==11 else 63,break_long_words=True,replace_whitespace=True) or [""]:
            if y>787:new("Continuación del informe")
            page.insert_text((38,y),line,fontsize=size,fontname="hebo" if bold else "helv",color=(.10,.20,.18))
            y+=size+4
        y+=7
    def source_link(label,url):
        nonlocal y
        from .atlas_context import safe_url
        u=safe_url(url)
        if not u:return
        if y>775:new("Continuación del informe")
        label=(str(label)+" | "+urlparse(u).netloc)[:104]
        page.insert_text((38,y),label,fontsize=9,color=(.08,.35,.48))
        width=fitz.get_text_length(label,fontname="helv",fontsize=9)
        page.insert_link({"kind":fitz.LINK_URI,"from":fitz.Rect(38,y-10,min(557,38+width),y+3),"uri":u})
        y+=17
    def table(headers,rows,widths,title,size=9.4):
        """Draw width-measured rows, repeating headers on continuation pages."""
        nonlocal y
        assert len(headers)==len(widths) and sum(widths)<=519
        leading=size+3
        pad=6
        def wrapped(value,width,font):
            value=str(value if value is not None else "N/D").replace("≥",">=").replace("≤","<=").replace("–","-").replace("—","-")
            lines=[]
            for part in value.split("\n"):
                line=""
                for word in part.split():
                    if fitz.get_text_length(word,fontname=font,fontsize=size)>width:
                        if line:lines.append(line);line=""
                        while fitz.get_text_length(word,fontname=font,fontsize=size)>width:
                            cut=1
                            while cut<len(word) and fitz.get_text_length(word[:cut+1],fontname=font,fontsize=size)<=width:cut+=1
                            lines.append(word[:cut]);word=word[cut:]
                    trial=(line+" "+word).strip()
                    if line and fitz.get_text_length(trial,fontname=font,fontsize=size)>width:
                        lines.append(line);line=word
                    else:line=trial
                lines.append(line)
            return lines
        def layout(values,header):
            font="hebo" if header else "helv"
            lines=[wrapped(v,w-2*pad,font) for v,w in zip(values,widths)]
            return lines,max(len(x) for x in lines)*leading+2*pad
        def draw(lines,height,header,idx):
            nonlocal y
            x=38
            for w,cell in zip(widths,lines):
                fill=(.07,.23,.22) if header else ((.94,.97,.95) if idx%2==0 else (1,1,1))
                page.draw_rect(fitz.Rect(x,y,x+w,y+height),color=(.82,.88,.85),fill=fill,width=.45)
                for n,line in enumerate(cell):
                    page.insert_text((x+pad,y+pad+size+n*leading),line,fontsize=size,fontname="hebo" if header else "helv",color=(1,1,1) if header else (.10,.20,.18))
                x+=w
            y+=height
        header_lines,hh=layout(headers,True)
        if y+hh+25>785:new(title)
        draw(header_lines,hh,True,0)
        for idx,row in enumerate(rows):
            if len(row)!=len(headers):raise ValueError("Invalid report table row")
            lines,h=layout(row,False)
            if y+h>785:
                new(title);draw(header_lines,hh,True,0)
            if y+h>785:raise ValueError("Report table row exceeds one page")
            draw(lines,h,False,idx)
        y+=12
    def image(data):
        nonlocal y
        if not data:return
        if y+385>787:new("Cartografía de evidencia")
        page.insert_image(fitz.Rect(38,y,557,y+389),stream=base64.b64decode(data),keep_proportion=True)
        y+=400
    def section(title):
        nonlocal y
        if y>705:new("Continuación del informe")
        text(title,14,True)
    irm=result["irm"]
    # Independent cover: no reuse of municipal branding or owner data.
    cover=doc.new_page(width=595,height=842)
    cover.draw_rect(fitz.Rect(0,0,595,155),color=None,fill=(.07,.23,.22))
    cover.insert_text((36,31),"PREDIOAI  |  ANÁLISIS TERRITORIAL",fontsize=10,color=(1,1,1))
    cover.insert_text((36,64),"Informe de prefactibilidad",fontsize=25,fontname="hebo",color=(1,1,1))
    cover.insert_text((36,93),f"Predio {irm['predio']}  |  {result['project']}",fontsize=14,color=(1,1,1))
    cover.insert_textbox(fitz.Rect(36,108,559,146),f"{irm.get('parish') or 'Parroquia no detectada'}  /  {irm.get('sector') or 'Sector no detectado'}  |  Consulta {result['generated_at'][:10]}",fontsize=11,color=(.88,.94,.92))
    indexed={l["key"]:l for l in result["layers"]}
    def panel(rect,label,data,description):
        cover.draw_rect(rect,color=(.83,.88,.85),fill=(.96,.97,.96),width=.7)
        cover.insert_text((rect.x0+10,rect.y0+20),label,fontsize=11,fontname="hebo",color=(.07,.23,.22))
        ir=fitz.Rect(rect.x0+7,rect.y0+29,rect.x1-7,rect.y1-35)
        if data: cover.insert_image(ir,stream=base64.b64decode(data),keep_proportion=True)
        else: cover.insert_textbox(ir,"No disponible en esta consulta",fontsize=12,align=1,color=(.35,.42,.39))
        cover.insert_textbox(fitz.Rect(rect.x0+9,rect.y1-31,rect.x1-9,rect.y1-3),description,fontsize=8,color=(.25,.36,.31))
    sat=indexed.get("imagery",{})
    ortho=indexed.get("orthophoto",{})
    if ortho.get("image"):
        panel(fitz.Rect(36,167,559,492),"Ortofotografía aérea del predio · IGM",ortho["image"],
              "Captura 12/06/2023 | fuente 30 cm | imagen histórica IGM; Sentinel-2 reciente en páginas interiores.")
    else:
        panel(fitz.Rect(36,167,559,492),"Entorno del predio · Sentinel-2",sat.get("image"),
              ("Captura "+sat.get("metrics",{}).get("acquisition_date","no disponible")+" | RGB 10 m | vista con margen de ~500 m; no es imagen en vivo.") if sat.get("image") else "Sin imagen válida; no se sustituye por fotografía genérica.")
    slope=indexed.get("slope",{});elevation=indexed.get("elevation",{})
    panel(fitz.Rect(36,503,292,727),"Elevación · buffer 500 m",elevation.get("image"),
          elevation.get("metrics",{}).get("source_label","Modelo no disponible")+"; contexto regional, no levantamiento.")
    panel(fitz.Rect(303,503,559,727),"Pendiente · buffer 500 m",slope.get("image"),
          slope.get("metrics",{}).get("source_label","Modelo no disponible")+"; contexto regional, no levantamiento.")
    if result.get("satellite_url"):
        cover.insert_text((36,738),"Ver imagen de mayor detalle en Google Maps (externo, si disponible)",fontsize=9,color=(.10,.36,.60))
        cover.insert_link({"kind":fitz.LINK_URI,"from":fitz.Rect(36,728,404,741),"uri":result["satellite_url"]})
    cover.insert_textbox(fitz.Rect(36,754,559,800),result["conclusion"],fontsize=11,fontname="hebo",color=(.10,.20,.18))
    cover.insert_text((36,816),"PredioAI  |  Evaluación preliminar  |  1",fontsize=9,color=(.35,.42,.39))
    new("Informe de prefactibilidad territorial")
    text(f"Predio {irm['predio']}  |  {irm.get('sector') or 'Sector no identificado'}  |  {irm.get('parish') or 'Parroquia no identificada'}",14,True)
    text(f"Escenario: {result['project']}  ·  IRM: {irm.get('date') or 'fecha no detectada'}  ·  Consulta: {result['generated_at'][:10]}")
    text(result["conclusion"],11,True)
    text("Fuente documental: IRM aportado; campos extraídos sin certificación. Datos personales del titular excluidos.")
    if result["reference"]:text(f"Coordenada referencial WGS84: {result['reference']['latitude']:.7f}, {result['reference']['longitude']:.7f}")
    text(result["parcel"]["note"])
    if result["parcel"].get("area_m2") is not None: text(f"Área de geometría catastral proyectada: {result['parcel']['area_m2']:,.1f} m² (referencial).",10)
    for k,label in (("area","Área según escritura (m²)"),("graphic_area","Área gráfica IRM (m²)"),("land_use","Uso de suelo"),("cos_pb","COS PB (%)"),("cos_total","COS total (%)"),("floors","Pisos"),("height","Altura (m)"),("services","Factibilidad declarada de servicios")):
        v=irm.get(k)
        text(f"{label}: {v if v is not None else 'No detectado'}",10)
    if irm.get("general_max_status")=="not_assigned":text("Edificabilidad general máxima: N/A (no asignada en IRM).",10)
    elif irm.get("general_max_status")=="assigned":text(f"Pisos de edificabilidad general máxima: {irm.get('general_max_floors')}",10)
    else:text("Edificabilidad general máxima: no detectada; verificar IRM.",10)
    for k,label in (("footprint_m2","Ocupación teórica PB"),("total_m2","Área computable total teórica")):
        if k in result["capacity"]: text(f"{label}: {result['capacity'][k]:,.2f} m² (antes de afectaciones; no es área autorizada).",10)
    new("Recomendaciones y condiciones")
    for r in result["recommendations"]:
        if y>725:new("Recomendaciones y condiciones")
        text(r["title"],12,True);text(r["text"],10)
    if result.get("map") and not indexed.get("cadastre_context",{}).get("image"):
        new("Localización del predio")
        image(result["map"]);text(result["parcel"]["source"],10)
    nonmap_started=False
    for l in sorted(result["layers"],key=lambda x:not bool(x.get("image") or x["key"]=="subgrade")):
        if l.get("image") or l["key"]=="subgrade":new(l["title"][:58])
        else:
            if not nonmap_started or y>665:new("Resultados y datos no disponibles")
            nonmap_started=True
            section(l["title"])
        text(l["summary"],11,True);text(l["detail"],10)
        for h in l.get("metrics",{}).get("hits",[])[:10]:
            pct=h.get("area_percent")
            text(h["class"]+(f": {pct}% de superficie (por clase)" if pct is not None else " (punto de referencia)")+" · "+", ".join(f"{k}: {v}" for k,v in h.get("attributes",{}).items()),10)
        if l.get("metrics",{}).get("classes"):
            text("Distribución de celdas: "+"; ".join(f"{c['label']}: {c['percent']}%" for c in l["metrics"]["classes"]),10)
        if l.get("image"):image(l["image"])
        text("Fuente: "+l["source"],10)
        if l["key"]=="atlas_precedents" and l.get("metrics"):
            m=l["metrics"]
            for ring in m["rings"]:
                text(f"Radio {ring['radius_m']} m: {ring['records'] if ring['records'] is not None else 'sin datos de'} registros; {ring['reviewed']} referentes revisados; {ring['higher'] if ring['higher'] is not None else 'sin dato de'} con más pisos reportados que el IRM.",10)
            if l.get("context_image"):
                new("Referentes cercanos · 2 km")
                text("Mapa ampliado. Los círculos son de 500 m y 2 km, medidos desde el punto de referencia. Los números corresponden al listado siguiente.",10)
                image(l["context_image"])
                text("Fuente: Atlas Quito · inventario y fuentes revisadas. Puntos no son linderos.",10)
            projects=m["reviewed"]+m["unlocated"]
            def name(p):
                return (p.get("map_label","")+". " if p.get("map_label") else "")+p["name"]
            def distance_label(p):
                return f"{p['distance_m']/1000:.2f} km" if p["distance_m"] is not None else "Sin geoloc."
            def val(v):
                return f"{v:g}" if isinstance(v,(int,float)) else str(v) if v is not None and v!="" else "N/D"
            new("Comparación de alturas y obra")
            text("Tabla 1. Pisos reportados y evidencia de construcción. La numeración corresponde a los mapas. N/D = dato no disponible o no verificado.",10)
            table(["Proyecto","Dist. aprox.","Pisos","Evidencia y alcance de altura","Estado y evidencia de obra"],
                [[name(p),distance_label(p),val(p.get("levels")),p.get("level_note") or "N/D",
                  (p.get("status") or "N/D")+"\n"+(p.get("status_note") or "")] for p in projects],
                [104,47,51,145,172],"Comparación de alturas y obra",size=9.1)
            text("No se ha inspeccionado la obra. Un anuncio, un registro histórico o una propuesta no certifican pisos construidos, niveles sobre rasante ni licencias.",10)
            new("Comparación normativa y localización")
            text("Tabla 2. Edificabilidad del IRM y PUGS en los puntos de referencia de los proyectos. El punto no sustituye la consulta del polígono predial.",10)
            max_irm=("N/A" if irm.get("general_max_status")=="not_assigned" else val(irm.get("general_max_floors")))
            zone_rows=[[f"Predio {irm['predio']} (IRM)",irm.get("land_use") or "N/D",val(irm.get("floors")),max_irm,"IRM aportado; verificar vigencia y condiciones."]]
            for p in projects:
                zs=p.get("zoning") or [{}]
                for z in zs:
                    ztext=" / ".join(str(z[k]) for k in ("cod_uso_pr","cod_edi_ba","tratamient") if z.get(k)) or "N/D"
                    zone_rows.append([name(p),ztext,val(z.get("pisos_ba")),val(z.get("pisos_gm")),p.get("location_note") or "Precisión no verificada."])
            table(["Proyecto","Uso / código / tratamiento","Pisos básicos","Máx. general","Precisión y localización"],zone_rows,
                [116,115,53,65,170],"Comparación normativa y localización",size=9.2)
            notes=list(dict.fromkeys(p.get("zoning_note") for p in projects if p.get("zoning_note")))
            for note in notes:text(note,10)
            source_link("PUGS municipal · capa Uso de suelo y edificabilidad",m.get("zoning_source"))
            new("Comparación comercial y fuentes")
            text("Tabla 3. Referentes de oferta y ventas acumuladas. N/D indica ausencia de dato comparable.",10)
            market=[]
            for p in projects:
                sales=f"{p['sales_sold']} de {p['sales_total']} ({100*p['sales_sold']/p['sales_total']:.1f}%)" if p.get("sales_sold") is not None and p.get("sales_total") else "N/D"
                market.append([name(p),p.get("kind") or "N/D",val(p.get("units")),f"USD {p['asking_from_usd']:,.0f}" if p.get("asking_from_usd") else "N/D",p.get("area_note") or "N/D",sales])
            table(["Proyecto","Tipología","Unid.","Oferta desde","Área anunciada","Ventas acumuladas"],market,[117,75,37,75,137,78],"Comparación comercial y fuentes",size=8.9)
            text("No se calcula USD/m² con precios iniciales y áreas no emparejadas. Ventas acumuladas no equivalen a absorción mensual; consultar la fecha de la fuente.",10)
            section("Fuentes de evidencia por proyecto")
            for p in projects:
                for src in p.get("sources",[]):
                    source_link(f"{p.get('map_label') or p['name']} · {src['label']}",src["url"])
            if m["candidates"]:
                new("Registros cercanos por verificar")
                text("Tabla 4. Hasta 25 registros de Atlas (incluye fases repetidas y referentes ya revisados). No representan edificios únicos ni construcción comprobada.",10)
                table(["Proyecto / registro","Distancia aprox.","Estado registrado","Fecha del registro"],
                    [[p.get('name') or 'Sin nombre',distance_label(p),p.get('stage') or 'Sin dato',p.get('asOf') or 'Sin fecha'] for p in m["candidates"]],
                    [237,73,118,91],"Registros cercanos por verificar",size=9)
                source_link("Abrir Atlas Quito para registros y fuentes",m["atlas_url"])
            new("Resumen y decisión de composición")
            if m.get("basic_floors") is not None:
                count=sum(p.get("levels") is not None and p["levels"]>m["basic_floors"] for p in m["reviewed"])
                text(f"Referentes cercanos: {len(m['reviewed'])} revisados; {count} declaran más pisos que el IRM. No son una prueba de que el predio tenga los mismos derechos.",11,True)
                text(f"IRM: {m['basic_floors']:g} pisos básicos. El número de niveles reportados por otro proyecto no modifica este dato.",11,True)
            if irm.get("general_max_status")=="not_assigned":text("Edificabilidad general máxima: N/A. No se ha identificado un derecho asignado para una torre de mayor altura.",11,True)
            elif irm.get("general_max_status")=="assigned":text(f"Máximo general consignado en IRM: {irm.get('general_max_floors')} pisos; verificar condiciones aplicables.",10)
            if result["capacity"].get("total_m2"):text(f"COS total teórico: {result['capacity']['total_m2']:,.0f} m² computables, antes de afectaciones. No es área vendible ni superficie autorizada.",10)
            text("Las reglas de pendientes negativas, redistribución del COS y planes parciales deben verificarse de forma individual. No asumir 10 pisos porque exista un edificio cercano de 10 o más.",10)
            source_link("PUGS · condiciones de altura y aprovechamiento", "https://habitat.quito.gob.ec/wp-content/uploads/2025/07/PLAN-DE-USO-Y-GESTION-DEL-SUELO.pdf#page=138")
            text("Escenario base: evaluar bloques dentro de la edificabilidad del IRM, área computable y restricciones. Escenarios de mayor altura: únicamente como hipótesis condicionadas a confirmación municipal y geotécnica. No suponer que un nivel bajo rasante es vendible, ni que se pueden sumar automáticamente redistribución y subsuelos.",10)
            text("Comparar con Atlas la oferta por tipología, área, precio y ventas fechadas; las tasas de absorción requieren cortes comparables, no desaparición de anuncios.",10)
            source_link("Abrir comparación interactiva",m["atlas_url"])
        if l["key"] in ("elevation","slope"):
            if l.get("metrics",{}).get("sources"):
                for source in l["metrics"]["sources"]:
                    for scope,tag in (("region","Buffer 500 m"),("parcel","Predio")):
                        m=source[scope]
                        if m.get("sufficient"):
                            if l["key"]=="elevation":
                                summary=f"cotas {m['elevation_min_m']}–{m['elevation_max_m']} m; desnivel {m['relief_m']} m"
                            else:summary=f"pendiente mediana {m['slope_median_pct']}%; celdas >=30%: {m['slope_gt30_cell_pct']}%"
                            text(f"{source['label']} | {tag}: {summary}; {m['cells']} celdas, cobertura {m['coverage_percent']}%.",10)
                        else:text(f"{source['label']} | {tag}: cobertura/celdas insuficientes.",10)
            if l.get("comparison_image"):
                new(l["title"]+" · modelo comparativo")
                text(l["comparison_detail"],10);image(l["comparison_image"]);text("Fuente: "+l["comparison_source"],10)
            if l["key"]=="elevation" and l.get("profile_image"):
                new("Perfiles regionales de elevación")
                text("Transectos de celdas nativas por el entorno. Las franjas indican centros de celdas dentro del predio; no son secciones de obra.",10)
                image(l["profile_image"]);text("Fuente: "+l["source"],10)
        if l["key"]=="subsurface" and l.get("metrics",{}).get("sites"):
            if l.get("profile_image"):
                new("Perfil geotécnico histórico cercano")
                text("Columnas USCS y ensayos SPT del sitio de origen. No representan un perfil del predio ni un modelo interpolado.",11,True)
                image(l["profile_image"]);text("Fuente: "+GEOTECH_SOURCE,10)
            new("Subsuelo: observaciones seleccionadas")
            text("Datos originales de sitios históricos cercanos; no constituyen un perfil del predio. Las profundidades se refieren al terreno del sitio de origen. N y N60 son golpes SPT; Vs30 en m/s. USCS: ML = limo de baja plasticidad; CL = arcilla de baja plasticidad; SM = arena limosa; SC = arena arcillosa.",10)
            for site in l["metrics"]["sites"]:
                section(f"{site['map_label']} | {site['id']} — {site['distance_m']} m")
                depth=site["final_depth_m"]
                text(f"Profundidad final registrada: {depth if depth is not None else 'no informada'} m. Referencia original: {site['source_ref'] or 'no informada'}. Código de calidad de datos: {site['quality_code'] or 'no informado'}.",10)
                if site["location_note"]:text("Nota de localización: "+site["location_note"],10)
                records=site["records"]
                def fmt(v):return "s/d" if v is None else str(v)
                for key,label,formatter,limit in (
                    ("geology","Descripción litológica",lambda v:f"{fmt(v['top_m'])}–{fmt(v['base_m'])} m: {v['description']}",8),
                    ("uscs","Clasificación USCS",lambda v:f"{fmt(v['top_m'])}–{fmt(v['base_m'])} m: {v['class']}",12),
                    ("spt","SPT",lambda v:f"{v['depth_m']} m: N={fmt(v['n'])}, N60={fmt(v['n60'])}",15),
                    ("vs30","Vs30",lambda v:f"{v['value_m_s']} m/s ({v['note'] or 'método no indicado'})",5),
                    ("moisture","Humedad histórica de muestra",lambda v:f"{fmt(v['depth_m'])} m: {v['moisture_pct']}%",8),
                    ("velocity","Velocidad de onda S",lambda v:f"{fmt(v['top_m'])}–{fmt(v['base_m'])} m: {v['value_m_s']} m/s",10)):
                    values=records[key]
                    if values:text(label+": "+"; ".join(formatter(v) for v in values[:limit])+(f" (mostrados {limit} de {len(values)} registros)" if len(values)>limit else "")+".",10)
            text("Fuente y referencias originales: "+GEOTECH_SOURCE,10)
        if l.get("parcel_image") and l["key"]!="imagery":
            new("Recorte catastral: "+l["title"][:43])
            image(l["parcel_image"])
            text("Recorte visual a la geometría catastral municipal; el exterior se excluye. No aumenta la resolución de la fuente.",10)
            text(l["detail"],10)
            if l.get("metrics",{}).get("scene_id"):
                text("Escena: "+l["metrics"]["scene_id"],10)
            text("Fuente: "+l["source"],10)
    data=doc.tobytes(garbage=4,deflate=True);doc.close()
    return data


def combined_report(entries, project):
    """Comparison and full reports in upload order; no unsupported ranking or totals."""
    doc=fitz.open()
    page=None;y=0
    def new():
        nonlocal page,y
        page=doc.new_page(width=595,height=842)
        page.draw_rect(fitz.Rect(0,0,595,100),color=None,fill=(.07,.23,.22))
        page.insert_text((36,32),"PREDIOAI  |  CARTERA DE PREDIOS",fontsize=10,color=(1,1,1))
        page.insert_text((36,63),"Prefactibilidad territorial comparativa",fontsize=20,fontname="hebo",color=(1,1,1))
        page.insert_text((36,84),PROJECT_TYPES[project],fontsize=11,color=(1,1,1))
        y=116
    def line(value,bold=False):
        nonlocal y
        for t in textwrap.wrap(str(value),83) or [""]:
            if y>785:new()
            page.insert_text((36,y),t,fontsize=11,fontname="hebo" if bold else "helv",color=(.10,.20,.18));y+=16
        y+=5
    new()
    line(f"IRM recibidos: {len(entries)} | Estudios completados: {sum(e['status']=='completed' for e in entries)}",True)
    line("Comparación preliminar. No se suman superficies ni se presume que los predios sean contiguos, compatibles o que puedan unificarse. Las diferencias de cobertura y resolución limitan la comparación.")
    for entry in entries:
        if y>640:new()
        r=entry.get("result")
        if not r:
            line(f"IRM {entry['index']+1}: {entry['status']}",True);line(entry.get("error","Sin estudio."));continue
        layers={l["key"]:l for l in r["layers"]}
        line(f"Predio {r['irm']['predio']} | {r['irm'].get('parish') or 'Parroquia no detectada'}",True)
        line(f"Área catastral: {r['parcel'].get('area_m2') if r['parcel'].get('area_m2') is not None else 'No disponible'} m²")
        for key in ("cadastre_context","elevation","slope","subgrade","atlas_precedents","geology","subsurface","landslide","road_local","imagery","orthophoto"):
            l=layers.get(key)
            if l: line(l["title"]+": "+l["summary"])
        if r["recommendations"]: line("Paso prioritario de revisión: "+r["recommendations"][0]["title"])
    toc=[[1,"Resumen comparativo",1]]
    for entry in entries:
        if entry.get("result"):
            r=entry["result"]
            toc.append([1,"Predio "+r["irm"]["predio"],len(doc)+1])
            with fitz.open(stream=base64.b64decode(r["pdf"]),filetype="pdf") as individual:
                doc.insert_pdf(individual)
    doc.set_toc(toc)
    data=doc.tobytes(garbage=4,deflate=True);doc.close()
    return data
