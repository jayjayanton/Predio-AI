"""Nearby published geotechnical observations; never predict on-site conditions."""
from __future__ import annotations

import csv
import math
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import Point
from shapely.ops import transform

SOURCE = "https://doi.org/10.5523/bris.ys9nfsd66knb21h3twx2rfin6"
MANUAL = "https://data.bris.ac.uk/data/dataset/ys9nfsd66knb21h3twx2rfin6"
CITATION = "Othman et al. (2023), QUITO/GEO-299 v1.1, University of Bristol, CC BY 4.0."
RADIUS_M = 2000
DATA = Path(__file__).resolve().parents[1] / "data" / "quito_geo299"
TO_UTM = Transformer.from_crs(4326,32717,always_xy=True)
TO_WGS = Transformer.from_crs(32717,4326,always_xy=True)
TABLES = ("GEOL","ISPT","VS30","LNMC","USCS","VELO")

def numeric(v):
    try:
        n=float(v)
        return n if math.isfinite(n) and n>=0 else None
    except (ValueError,TypeError):
        return None

@lru_cache(maxsize=1)
def read_database():
    def rows(name):
        with (DATA/(name+".csv")).open(encoding="utf-8-sig",newline="") as f:
            return list(csv.DictReader(f))
    loc=rows("LOCA")
    data={}
    for name in TABLES:
        index=defaultdict(list)
        for row in rows(name):
            index[row["LOCA_ID"]].append(row)
        data[name]=index
    return loc,data

def _unique(rows,keys,transformer):
    values=[]
    for row in rows:
        obj={name:transformer.get(name,lambda x:str(x).strip())(row.get(column,"")) for name,column in keys}
        if obj not in values:values.append(obj)
    return values

def _observations(site, tables):
    sid=site["LOCA_ID"]
    numbers={k:numeric for k in ("top_m","base_m","depth_m","n","n60","value_m_s","moisture_pct")}
    geol=_unique(tables["GEOL"].get(sid,[]),[("top_m","GEOL_TOP"),("base_m","GEOL_BASE"),("description","GEOL_ORIG")],numbers)
    uscs=_unique(tables["USCS"].get(sid,[]),[("top_m","USCS_TOP"),("base_m","USCS_BASE"),("class","USCS_CLAS")],numbers)
    spt=_unique(tables["ISPT"].get(sid,[]),[("depth_m","ISPT_DPT"),("n","ISPT_NVAL"),("n60","ISPT_N60")],numbers)
    vs=_unique(tables["VS30"].get(sid,[]),[("top_m","VS30_TOP"),("base_m","VS30_BASE"),("value_m_s","VS30_VAL"),("note","VS30_COM")],numbers)
    moisture=_unique(tables["LNMC"].get(sid,[]),[("depth_m","LNMC_DPT"),("moisture_pct","LNMC_MC")],numbers)
    velocity=_unique(tables["VELO"].get(sid,[]),[("top_m","VELO_TOP"),("base_m","VELO_BASE"),("value_m_s","VELO_VS")],numbers)
    geol=[r for r in geol if r["description"]]
    uscs=[r for r in uscs if r["class"]]
    spt=[r for r in spt if r["depth_m"] is not None and (r["n"] is not None or r["n60"] is not None)]
    vs=[r for r in vs if r["value_m_s"] is not None]
    moisture=[r for r in moisture if r["moisture_pct"] is not None]
    velocity=[r for r in velocity if r["value_m_s"] is not None]
    return {"geology":geol,"uscs":uscs,"spt":spt,"vs30":vs,"moisture":moisture,"velocity":velocity}

def nearby_observations(parcel, ref, radius=RADIUS_M):
    """Distance to parcel boundary or IRM point; count unique coordinates, not tests."""
    if parcel is None and ref is None: return None
    target=transform(TO_UTM.transform,parcel if parcel is not None else ref)
    loc,tables=read_database()
    sites=[]
    for row in loc:
        x,y=numeric(row.get("LOCA_NATE")),numeric(row.get("LOCA_NATN"))
        if x is None or y is None:continue
        p=Point(x,y); distance=target.distance(p)
        if distance>radius:continue
        lon,lat=TO_WGS.transform(x,y)
        records=_observations(row,tables)
        if not any(records.values()):continue
        sites.append({"id":row["LOCA_ID"],"distance_m":round(distance),"inside_mapped_parcel":bool(parcel is not None and target.covers(p)),
                      "longitude":lon,"latitude":lat,"coordinate_key":(x,y),"source_ref":row.get("LOCA_REF",""),
                      "final_depth_m":numeric(row.get("LOCA_FDEP")),"quality_code":row.get("LOCA_QUAL",""),
                      "location_note":row.get("LOCA_COM","").strip(),"location":row.get("LOCA_REM","").strip(),
                      "records":records,"_distance":distance})
    sites.sort(key=lambda s:(s["_distance"],s["id"]))
    # Nearest distinct locations for the list, and closest depth-bearing and
    # Vs30 record even if nearer locations only contain surface samples.
    picks=[];keys=set()
    for s in sites:
        if s["coordinate_key"] not in keys:
            picks.append(s);keys.add(s["coordinate_key"])
        if len(picks)>=4:break
    for predicate in (lambda s:bool(s["records"]["spt"]),
                      lambda s:bool(s["records"]["vs30"]),
                      lambda s:bool(s["records"]["geology"])):
        hit=next((s for s in sites if predicate(s)),None)
        if hit and hit not in picks:picks.append(hit)
    # Keep multiple source records at one location distinct; avoid falsely
    # counting them as separate geographic sampling points.
    for i,s in enumerate(picks,1):s["map_label"]=str(i)
    metrics={"radius_m":radius,"location_count":len({s["coordinate_key"] for s in sites}),
             "record_site_count":len(sites),"within_mapped_parcel_count":len({s["coordinate_key"] for s in sites if s["inside_mapped_parcel"]}),
             "nearest_m":sites[0]["distance_m"] if sites else None,
             "nearest_spt_m":next((s["distance_m"] for s in sites if s["records"]["spt"]),None),
             "nearest_vs30_m":next((s["distance_m"] for s in sites if s["records"]["vs30"]),None),
             "sites":[{k:v for k,v in s.items() if k not in ("coordinate_key","_distance")} for s in picks]}
    # map all distinct coordinates once, with numbered selected sites displayed separately.
    metrics["points"]=[{"longitude":x,"latitude":y} for x,y in sorted({(s["longitude"],s["latitude"]) for s in sites})]
    return metrics
