import base64
import fitz
from shapely.geometry import Point, box
from app.site_feasibility import parse_irm, geographic, PILOT, chart, report_pdf, recommendations, parse_number, unavailable


def sample_pdf():
    # Minimal documentary format, deliberately excludes real owner details.
    d=fitz.open();p=d.new_page()
    p.insert_text((40,30),"INFORME DE REGULACIÓN METROPOLITANA")
    for y,label,value in [(70,"Número de predio:","247315"),(90,"Coordenadas SIRES DMQ:","504667.74 / 9986343.50"),(110,"Área según escritura:","10,000.00 m2"),(130,"COS PB:","80.00 %"),(150,"COS total:","240.00 %"),(170,"Área regularizada:","NO")]:
        p.insert_text((40,y),label,fontsize=8);p.insert_text((220,y),value,fontsize=8)
    p.insert_text((40,200),"Nombre: OMITIR TITULAR")
    return d.tobytes()


def test_extract_whitelisted_irm_and_explicit_crs():
    irm=parse_irm(sample_pdf())
    assert irm["predio"]=="247315"
    assert irm["area"]==10000 and irm["cos_total"]==240
    assert "OMITIR TITULAR" not in str(irm)
    assert irm["flags"]
    assert abs(geographic(irm).x+78.4580881)<1e-6


def test_number_decimal_formats():
    assert parse_number("10,000.00 m2")==10000
    assert parse_number("10.000,00 m2")==10000
    assert parse_number("80,00 %")==80


def test_report_has_real_map_and_preliminary_caveat():
    p=box(-78.459,-.124,-78.458,-.123)
    ref=Point(-78.4585,-.1235)
    raster=chart((-78.460,-.125,-78.457,-.122),p,ref,title="Mapa de prueba")
    assert base64.b64decode(raster).startswith(b"\x89PNG")
    layer=unavailable("slope","Topografía","https://example.org")
    result={"irm":PILOT,"project":"Conjunto","generated_at":"2026-12-28","reference":{"longitude":ref.x,"latitude":ref.y},
            "parcel":{"note":"Referencia","source":"https://example.org","geometry":None,"area_m2":None},"capacity":{"total_m2":24000},
            "layers":[layer],"recommendations":recommendations(PILOT,[layer],"apartments",False),"conclusion":"Estudio preliminar condicionado.","map":raster}
    data=report_pdf(result)
    with fitz.open(stream=data,filetype="pdf") as doc:
        text=" ".join(x.get_text() for x in doc)
        assert "Estudio preliminar condicionado" in text
        assert "24,000.00" in text
        assert "Obtener topografía" in text and any(p.get_images() for p in doc)


def test_exact_parcel_clip_masks_raster_outside_and_holes():
    import io
    import numpy as np
    from PIL import Image
    from shapely.geometry import Polygon
    parcel=Polygon([(0.1,0.1),(.9,.1),(.9,.9),(.1,.9)],holes=[[(.4,.4),(.6,.4),(.6,.6),(.4,.6)]])
    img=chart((0,0,1,1),parcel,None,raster=(np.full((10,10,3),(150,30,50),dtype=np.uint8),(0,0,1,1)),clip_to_parcel=True)
    im=Image.open(io.BytesIO(base64.b64decode(img)))
    assert im.getpixel((24+245,47+245))==(238,241,238) # hole
    assert im.getpixel((24+10,47+100))==(238,241,238) # exterior
    assert im.getpixel((24+100,47+100))==(150,30,50) # interior


def test_sentinel_url_allowlist():
    import pytest
    from app.site_feasibility import sentinel_asset
    item={"assets":{"visual":{"href":"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/a/TCI.tif"}}}
    assert sentinel_asset(item,"visual").endswith("TCI.tif")
    for url in ["http://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/a.tif","https://example.org/a.tif","https://sentinel-cogs.s3.us-west-2.amazonaws.com@evil.org/sentinel-s2-l2a-cogs/a.tif"]:
        item["assets"]["visual"]["href"]=url
        with pytest.raises(ValueError): sentinel_asset(item,"visual")


def test_batch_automatic_results_and_failed_irm(monkeypatch):
    import time
    from fastapi.testclient import TestClient
    from app import main
    from app.site_feasibility import combined_report
    async def fake_analyze(irm, project):
        result={"irm":irm,"project":"Vivienda","generated_at":"2026-12-28","reference":None,"parcel":{"note":"Referencia","source":"https://example.org","area_m2":1000},"capacity":{},"layers":[],"recommendations":[],"conclusion":"Preliminar","map":None}
        result["pdf"]=base64.b64encode(report_pdf(result)).decode()
        return result
    monkeypatch.setattr(main,"analyze_site",fake_analyze)
    main._SITE_JOBS.clear()
    with TestClient(main.app) as client:
        first=sample_pdf()
        with fitz.open(stream=first,filetype="pdf") as d:
            p=d[0]
            rect=p.search_for("247315")[0]
            p.add_redact_annot(rect,fill=(1,1,1));p.apply_redactions()
            p.insert_text((220,70),"247316",fontsize=8)
            second=d.tobytes()
        r=client.post("/api/site-feasibility/jobs",files=[("files",("one.pdf",first,"application/pdf")),("files",("two.pdf",second,"application/pdf")),("files",("dup.pdf",first,"application/pdf")),("files",("bad.pdf",b"bad","application/pdf"))],data={"project":"housing"})
        assert r.status_code==202,r.text
        uri="/api/site-feasibility/jobs/"+r.json()["job_id"]
        for _ in range(100):
            response=client.get(uri);data=response.json()
            if data["status"]!="processing":break
            time.sleep(.02)
        assert data["status"]=="completed"
        assert [e["status"] for e in data["entries"]]==["completed","completed","duplicate","failed"]
        assert "irm" not in data["entries"][0] and "OMITIR TITULAR" not in str(data)
        assert data["finished_count"]==4 and response.headers["cache-control"]=="no-store"
        with fitz.open(stream=base64.b64decode(data["pdf"]),filetype="pdf") as doc:
            assert [e[1] for e in doc.get_toc()]==["Resumen comparativo","Predio 247315","Predio 247316"]
            assert "247315" in doc[0].get_text() and "247316" in doc[0].get_text()
        assert client.get("/api/site-feasibility/jobs/invalid").status_code==404
    main._SITE_JOBS.clear()


def test_geotechnical_context_distinguishes_observations_from_parcel():
    from app.site_feasibility import geotech_context
    ref=geographic(PILOT)
    parcel=ref.buffer(.0002)
    result=geotech_context(parcel,ref)
    m=result["metrics"]
    assert result["status"]=="available" and m["location_count"]>0
    assert 0<m["nearest_m"]<m["nearest_spt_m"]<2000
    assert m["within_mapped_parcel_count"]==0
    spt=next(s for s in m["sites"] if s["records"]["spt"])
    assert spt["final_depth_m"]>0
    assert any(s["final_depth_m"]==0 for s in m["sites"])
    assert result["image"] and "No se interpola" in result["detail"]


def test_cadastral_neighbors_are_distance_filtered_and_exclude_subject(monkeypatch):
    import asyncio
    from shapely.geometry import mapping
    from app import site_feasibility as sf
    p=box(-78.459,-.124,-78.458,-.123)
    def feature(pid,geom):return {"properties":{"predio":pid},"geometry":mapping(geom)}
    async def query(*args,**kwargs):
        return [feature(247315,p),feature(2,box(-78.458,-.124,-78.4578,-.123)),feature(2,box(-78.4578,-.124,-78.4576,-.123)),feature(3,box(-78.440,-.124,-78.439,-.123))]
    monkeypatch.setattr(sf,"query",query)
    result=asyncio.run(sf.cadastre_context(None,p,p.centroid,"247315"))
    assert result["metrics"]["neighbor_count"]==1
    assert result["metrics"]["radius_m"]==250 and result["image"]


def test_satellite_url_is_external_and_centers_target():
    from app.site_feasibility import satellite_link
    from urllib.parse import urlparse,parse_qs
    url=urlparse(satellite_link(Point(-78.4581,-.1234)))
    assert url.hostname=="www.google.com"
    args=parse_qs(url.query)
    assert args["basemap"]==["satellite"] and args["center"]==["-0.1234000,-78.4581000"]


def test_orthophoto_uses_verified_wms_and_rejects_missing_data(monkeypatch):
    import io
    import httpx
    import pytest
    from PIL import Image
    from app import site_feasibility as sf
    ref=geographic(PILOT);p=ref.buffer(.0003)
    assert sf.IGM_ORTHO_BOUNDS[0]<ref.x<sf.IGM_ORTHO_BOUNDS[2]
    with pytest.raises(ValueError):sf.orthophoto(None,Point(-79,-.6))
    transparent=False
    def request(req):
        assert str(req.url).startswith(sf.IGM_ORTHO)
        assert req.url.params["LAYERS"]==sf.IGM_ORTHO_LAYER
        assert req.url.params["SRS"]=="EPSG:4326"
        buf=io.BytesIO()
        Image.new("RGBA",(int(req.url.params["WIDTH"]),int(req.url.params["HEIGHT"])),(10,120,25,0 if transparent else 255)).save(buf,format="PNG")
        return httpx.Response(200,headers={"content-type":"image/png"},content=buf.getvalue())
    original=httpx.Client
    monkeypatch.setattr(sf.httpx,"Client",lambda **kw:original(transport=httpx.MockTransport(request)))
    r=sf.orthophoto(p,ref)
    assert r["metrics"]["source_resolution_m"]==.3 and r["metrics"]["acquisition_date"]=="2023-06-12"
    assert r["image"] and r["metrics"]["valid_sample_percent"]==100
    transparent=True
    with pytest.raises(ValueError):sf.orthophoto(p,ref)


def synthetic_terrain():
    import numpy as np
    from pyproj import Transformer
    from rasterio.crs import CRS
    from rasterio.transform import from_origin
    from shapely.ops import transform
    from app import site_feasibility as sf
    ref=geographic(PILOT)
    center=transform(sf.PROJECTION.transform,ref)
    parcel_utm=box(center.x-60,center.y-60,center.x+60,center.y+60)
    parcel=transform(Transformer.from_crs(32717,4326,always_xy=True).transform,parcel_utm)
    # Exact plane: 24% east-west and 18% north-south = 30% grade.
    yy,xx=np.indices((44,44))
    z=2700+xx*7.2+yy*5.4
    grid=z,from_origin(center.x-660,center.y+660,30,30),CRS.from_epsg(32717)
    return grid,parcel,ref


def test_terrain_native_stats_and_true_buffer():
    import numpy as np
    from app import site_feasibility as sf
    grid,parcel,ref=synthetic_terrain()
    e=sf.terrain_grid_evidence(grid,parcel,ref)
    assert e["parcel"]["cells"]==16
    assert e["parcel"]["slope_median_pct"]==30.0
    assert e["parcel"]["relief_m"]==37.8
    assert 1000<e["region"]["cells"]<1300
    assert e["region"]["slope_median_pct"]==30.0
    assert e["region"]["coverage_percent"]==100
    point=sf.terrain_grid_evidence(grid,None,ref)
    assert not point["parcel"]["sufficient"] and point["parcel"]["cells"]==0
    assert 850<point["region"]["cells"]<900
    z,aff,crs=grid
    z=z.copy();z[20:24,20:24]=np.nan
    assert not sf.terrain_grid_evidence((z,aff,crs),parcel,ref)["parcel"]["sufficient"]


def test_regional_terrain_comparison_and_fallback(monkeypatch):
    from app import site_feasibility as sf
    grid,parcel,ref=synthetic_terrain()
    monkeypatch.setattr(sf,"read_igm_terrain",lambda _b:grid)
    monkeypatch.setattr(sf,"read_copernicus_terrain",lambda _b:grid)
    bounds=sf.bbox_for(parcel,500)
    layers=sf.terrain_layers(bounds,parcel,ref)
    assert [l["key"] for l in layers]==["elevation","slope"]
    assert all(l["metrics"]["buffer_m"]==500 and l["metrics"]["source_label"]=="IGM MDT 30 m" for l in layers)
    assert all(l["image"] and l["comparison_image"] and len(l["metrics"]["sources"])==2 for l in layers)
    assert layers[0]["profile_image"]
    assert all(not l.get("parcel_image") for l in layers)
    screen=sf.subgrade_screening(layers,parcel)
    assert screen["status"]=="review" and all(v is None for v in screen["metrics"].values())
    def fail(_b):raise ValueError("source unavailable")
    monkeypatch.setattr(sf,"read_igm_terrain",fail)
    fallback=sf.terrain_layers(bounds,parcel,ref)
    assert all(l["metrics"]["source_label"]=="Copernicus DSM ~30 m" and not l.get("comparison_image") for l in fallback)
    monkeypatch.setattr(sf,"read_copernicus_terrain",fail)
    assert all(l["status"]=="unavailable" for l in sf.terrain_layers(bounds,parcel,ref))


def test_atlas_nearby_distinct_sources_and_cumulative_buffers():
    import json
    from app.atlas_context import neighborhood,EVIDENCE,distance,atlas_link
    from shapely.geometry import Point
    evidence=json.loads(EVIDENCE.read_text())
    # Registry rows can repeat a development; curated evidence is one row.
    p={"lat":-.123448593613,"lon":-78.45808809766}
    catalog={"projects":[{"id":"a","name":"Registro 1","lat":-.124,"lon":-78.454,"stage":"Histórico"},
                         {"id":"b","name":"Registro 2","lat":-.124,"lon":-78.454,"stage":"Histórico"}]}
    r=neighborhood(p,catalog,evidence,{"buildings":[]},3,"CARMEN BAJO")
    assert r["rings"][0]["records"]==2 and r["rings"][-1]["records"]==2
    assert r["rings"][1]["higher"]==2 and r["rings"][-1]["higher"]==3
    assert len([x for x in r["reviewed"] if x["id"]=="santa-catalina"])==1
    assert next(x for x in r["reviewed"] if x["id"]=="high-park")["levels"]==16
    assert r["unlocated"][0]["id"]=="calma-ii" and r["unlocated"][0]["distance_m"] is None
    assert distance(p,p)==0
    assert "#lat=" in atlas_link(Point(p["lon"],p["lat"]),3) and "predio" not in atlas_link(Point(p["lon"],p["lat"]),3).split("#")[1]
    missing=neighborhood(p,None,evidence,None,None)
    assert missing["rings"][0]["records"] is None and missing["rings"][0]["higher"] is None


def test_atlas_layer_automatic_and_pdf_evidence(monkeypatch):
    import asyncio,json
    from app import site_feasibility as sf
    from app.atlas_context import EVIDENCE
    async def load(_):
        return {"projects":[]},json.loads(EVIDENCE.read_text()),{"buildings":[]},"Test snapshot"
    monkeypatch.setattr(sf,"load_atlas",load)
    monkeypatch.setattr(sf,"atlas_background",lambda _:None)
    ref=geographic(PILOT);parcel=ref.buffer(.0003)
    r=asyncio.run(sf.atlas_precedents(None,parcel,ref,PILOT))
    assert r["status"]=="available" and r["image"] and r["context_image"]
    assert r["metrics"]["rings"][-1]["higher"]==3
    assert len(r["metrics"]["reviewed"])==5
    assert "Atlas Quito" in r["title"]
    # Check the same report generator used for subsequent uploads.
    result={"irm":{**PILOT,"general_max_status":"not_assigned"},"project":"Conjunto",
            "generated_at":"2026-12-28","reference":{"longitude":ref.x,"latitude":ref.y},
            "parcel":{"note":"Referencia","source":"https://example.org","geometry":None,"area_m2":None},
            "capacity":{"total_m2":24000},"layers":[r],"recommendations":[],
            "conclusion":"Estudio preliminar condicionado.","map":None}
    r["metrics"]["candidates"]=[{"name":f"Registro {i:02d}","distance_m":i*10,"stage":"En construcción","asOf":"2026-01-01"} for i in range(25)]
    with fitz.open(stream=report_pdf(result),filetype="pdf") as doc:
        pages=[p.get_text() for p in doc]
        for title in ("Comparación de alturas y obra","Comparación normativa y localización","Comparación comercial y fuentes","Registros cercanos por verificar","Resumen y decisión de composición"):
            assert any(title in page for page in pages)
        assert any("High Park Living" in page and "16" in page and "En construcción" in page for page in pages)
        assert any("Predio 247315 (IRM)" in page and "N/A" in page for page in pages)
        assert any("Registro 24" in page for page in pages)
        assert any("Ventas acumuladas" in page for page in pages)
        assert any("87 de 269" in page for page in pages)
        for p in doc:
            for b in p.get_text("blocks"):
                # Validate all table/footer text remains within the physical page.
                assert 0<=b[0]<=b[2]<=595 and 0<=b[1]<=b[3]<=842
        assert any("bde.fin.ec" in link.get("uri","") for p in doc for link in p.get_links())
