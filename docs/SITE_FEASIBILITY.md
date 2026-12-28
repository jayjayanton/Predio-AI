# Análisis territorial / site feasibility

Open the `#territorio` route or choose Análisis territorial from the navigation.
It accepts text-bearing Quito IRM PDFs (maximum 15 MB) without a blueprint;
the demo uses only non-owner fields from the user-supplied IRM for predio 247315.
No actual IRM or personal owner identifiers are committed or persisted.

## Data and methodology

- Resolve the exact predio using the municipal February 2026 FeatureServer.
  Verify the numeric identifier, geometry validity and agreement (within 50 m)
  with the document's explicitly labeled SIRES-DMQ reference point when present.
- Compute parcel area in a metre-based projection; no replacement of deed area.
- Read a small range of the public Copernicus GLO-30 COG (DSM, ~30 m) using a bounded
  HTTP range reader. Estimate percent slope via first derivatives using geodesic
  pixel spacing. Compute center-cell statistics, not subpixel area estimates.
  Fewer than three valid cells, less than 75% valid center cells, a failed source,
  or a DEM tile boundary suppresses parcel statistics. Prefer a surveyed or
  higher-resolution bare-earth DTM for design.
- Query IIGE general geology and 1:100,000 geologic units, deposits and faults;
  general geology scale/date not asserted. Query bounded GeoQuito PUGS 2024
  movement, flood, subsidence, volcanic, ashfall, hydrography and road layers.
  Area by class is unioned on the parcel; different classes may overlap.
  Self-touching source geometries are repaired only for preliminary overlays,
  disclosed in the layer result; cadastral boundaries are never repaired.
  Distances are straight-line proximity to mapped features, not travel routes,
  legal access, setbacks, actual service capacity or absence of unmapped features.
- Generate north-up maps from actual source geometry and raster values with
  legend, scale, and cadastral outline/reference point; the generated PDF includes
  these maps and source URLs. Requests returning no features, incomplete data
  or unknown coverage are not evidence of safety.
- Soil moisture, depth to groundwater, capacity, excavation cost, detailed utility
  access, permitted use and final feasibility require further evidence. No
  composite suitability score or engineering foundation recommendation is made.
- IRM data are candidates from explicit layout labels; scanned and conflicting
  documents are not guessed. Regulatory statements remain documentary and must
  be verified with the municipality and relevant professionals.

`POST /api/site-feasibility` (multipart: file, project) and
`GET /api/site-feasibility/example?project=apartments` return the findings,
map images in base64 PNG, and a generated base64 PDF. The example retrieves
current geographic data on demand. Data-source terms need confirmation before
commercial redistribution; attribution is included in each report.
