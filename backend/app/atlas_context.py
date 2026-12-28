"""Atlas Quito: bounded public catalog join, independent of IRM document/private data."""
from __future__ import annotations
import asyncio
import json
import math
from pathlib import Path
from urllib.parse import urlparse, urlencode

ATLAS="https://jayjayanton.github.io/atlas-quito/"
RADII=(500,2000,5000)
EARTH=6371008.8
EVIDENCE=Path(__file__).resolve().parents[1]/"data"/"atlas_precedent_evidence.json"
PUGS_NOTE="Consulta cartográfica PUGS en el punto publicado, no licencia ni verificación de la parcela del proyecto."

def is_number(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)

def valid_point(p):
    return isinstance(p,dict) and is_number(p.get("lat")) and is_number(p.get("lon")) and abs(p["lat"])<=90 and abs(p["lon"])<=180

def distance(a,b):
    if not valid_point(a) or not valid_point(b):return None
    l1,l2=math.radians(a["lat"]),math.radians(b["lat"])
    dl=l2-l1;dp=math.radians(b["lon"]-a["lon"])
    h=math.sin(dl/2)**2+math.cos(l1)*math.cos(l2)*math.sin(dp/2)**2
    return EARTH*2*math.asin(min(1,math.sqrt(h)))

def safe_url(s):
    if not isinstance(s,str):return None
    p=urlparse(s)
    return s if p.scheme=="https" and p.netloc and not p.username and not p.password and len(s)<1500 else None

def atlas_link(ref,base):
    args={"lat":f"{ref.y:.7f}","lon":f"{ref.x:.7f}"}
    if is_number(base) and 1<=base<=100:args["base"]=int(base)
    return ATLAS+"entorno.html#"+urlencode(args)

def validate_evidence(d):
    if not isinstance(d,dict) or d.get("schema_version")!=1 or not isinstance(d.get("projects"),list) or len(d["projects"])>1000:raise ValueError("Evidencia Atlas no válida")
    if any(not isinstance(p,dict) or not isinstance(p.get("id"),str) or not isinstance(p.get("name"),str) for p in d["projects"]):raise ValueError("Registros Atlas inválidos")
    return d

async def public_json(client,path):
    if path not in {"inventory.json","precedent-evidence.json","benchmark-data.json"}:raise ValueError("Ruta Atlas no permitida")
    content=bytearray()
    async with client.stream("GET",ATLAS+path,timeout=12) as response:
        response.raise_for_status()
        async for chunk in response.aiter_bytes():
            content.extend(chunk)
            if len(content)>4_000_000:raise ValueError("Catálogo Atlas excede límite")
    data=json.loads(content)
    if not isinstance(data,dict):raise ValueError("Catálogo Atlas inválido")
    return data

async def load_atlas(client):
    """Read the same public assets as Atlas' neighborhood page. Degrade explicitly."""
    catalog,evidence,docs=await asyncio.gather(*(public_json(client,p) for p in ("inventory.json","precedent-evidence.json","benchmark-data.json")),return_exceptions=True)
    if not isinstance(catalog,dict) or not isinstance(catalog.get("projects"),list):catalog=None
    if not isinstance(docs,dict) or not isinstance(docs.get("buildings"),list):docs=None
    try:
        evidence=validate_evidence(evidence)
        origin="Atlas Quito · evidencia publicada"
    except ValueError:
        evidence=validate_evidence(json.loads(EVIDENCE.read_text(encoding="utf8")))
        origin="Copia de respaldo fechada; evidencia publicada no disponible"
    return catalog,evidence,docs,origin

def neighborhood(point,catalog,evidence,docs,basic,sector=None):
    if not valid_point(point):raise ValueError("Punto Atlas inválido")
    basic=basic if is_number(basic) and basic>0 else None
    evidence=validate_evidence(evidence)
    records=[p for p in (catalog or {}).get("projects",[]) if isinstance(p,dict)]
    by_id={p.get("id"):p for p in records if isinstance(p.get("id"),str)}
    reviewed=evidence["projects"]
    known={i for p in reviewed for i in p.get("catalog_ids",[]) if isinstance(i,str)}
    extra=[]
    for d in (docs or {}).get("buildings",[]):
        if not isinstance(d,dict):continue
        k=d.get("project");c=by_id.get(k)
        if not c or k in known or not is_number(d.get("levels")) or d["levels"]<=0:continue
        extra.append({"id":k,"name":d.get("label") or c.get("name"),"kind":"Proyecto","lat":c.get("lat"),"lon":c.get("lon"),"levels":d["levels"],
                      "level_note":d.get("levelsNote") or "Niveles anunciados, sin desglose de rasante.","status":c.get("stage") or "Por verificar",
                      "status_note":"Estado del catálogo, no constatación de obra.","location_note":"Punto del catálogo: "+str(c.get("precision") or "precisión por verificar"),
                      "sources":[{"label":"Fuente de arquitectura Atlas","url":d.get("source")}],"catalog_ids":[k],"units":d.get("residences"),"zoning":[],"sector":c.get("zone")})
    all_rows=[]
    for p in reviewed+extra:
        row={k:p.get(k) for k in ("id","name","kind","lat","lon","levels","level_note","status","status_note","location_note","units","asking_from_usd","area_note","sales_sold","sales_total","zoning","zoning_note","sector")}
        row["sources"]=[{"label":str(s.get("label") or "Fuente")[:180],"url":safe_url(s.get("url"))} for s in p.get("sources",[]) if isinstance(s,dict) and safe_url(s.get("url"))]
        row["distance_m"]=distance(point,p)
        if not is_number(row.get("levels")) or row["levels"]<=0:row["levels"]=None
        all_rows.append(row)
    near=sorted((p for p in all_rows if p["distance_m"] is not None and p["distance_m"]<=5000),key=lambda x:x["distance_m"])
    for i,r in enumerate(near):r["map_label"]=str(i+1)
    candidates=[]
    for p in records:
        d=distance(point,p)
        if d is not None and d<=5000:
            candidates.append({"id":p.get("id"),"name":p.get("name"),"stage":p.get("stage"),"asOf":p.get("asOf"),"precision":p.get("precision"),"lat":p["lat"],"lon":p["lon"],"source":safe_url(p.get("source")),"distance_m":d})
    candidates.sort(key=lambda x:x["distance_m"])
    rings=[]
    for r in RADII:
        inside=[p for p in near if p["distance_m"]<=r]
        rings.append({"radius_m":r,"records":sum(p["distance_m"]<=r for p in candidates) if catalog is not None else None,
                      "reviewed":len(inside),"higher":sum(p["levels"] is not None and p["levels"]>basic for p in inside) if basic is not None else None})
    unlocated=[p for p in all_rows if p["distance_m"] is None and sector and p.get("sector") and str(p["sector"]).strip().casefold()==str(sector).strip().casefold()]
    return {"reviewed":near,"candidates":candidates[:25],"candidate_count":len(candidates) if catalog is not None else None,"unlocated":unlocated,
            "rings":rings,"basic_floors":basic,"catalog_available":catalog is not None,"reviewed_date":evidence.get("reviewed"),
            "benchmark_available":docs is not None,"zoning_source":safe_url(evidence.get("zoning_source"))}
