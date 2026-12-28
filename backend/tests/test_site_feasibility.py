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
