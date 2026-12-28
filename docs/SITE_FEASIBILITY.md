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

## Automated batch workflow and real imagery

- Select 1–5 IRMs (15 MB each; 30 MB total): file selection starts the job
  automatically, using the selected project type. A single token-protected
  process-local job runs at a time; polls show per-document state. A stop
  request prevents starting additional parcels after the current one.
- Duplicate parcel numbers use the first document; unreadable IRMs are reported
  individually. All successfully analyzed parcels have individual reports.
  Multiple inputs also produce a comparison PDF containing a summary and full
  individual reports with PDF bookmarks. No inferred parcel aggregation or
  investment rating is used.
- The municipal boundary, not a rectangular buffer or the sketch in the IRM,
  masks the visual, slope and intersecting polygon layers. Context maps remain
  available for review of neighboring features.
- For real-color imagery, search the public Element 84 Earth Search STAC
  Sentinel-2 L2A catalog over the last 180 days. Test two recent and up to five
  low scene-cloud candidates covering the target, using local SCL pixels.
  Accept only scenes with >=80% accepted target pixels (vegetation, bare ground,
  water); display other pixels as gray. RGB visual COG is 10 m, SCL 20 m, read
  via bounded range requests and nearest-neighbor reprojection. The observation
  date, source and scene identifier are recorded. It is not live imagery,
  orthophotography, or evidence of physical lot boundaries. Do not substitute
  stock or synthetic imagery when the source fails.
- The PDF cover has actual imagery, clipped slope and mapped geology; detail
  pages preserve context, attribution and limitations. Cover maps do not
  imply more spatial resolution than the inputs.
- POST `/api/site-feasibility/jobs` (multipart: repeated `files`, `project`;
  alternatively `example=true` with no files) returns 202 and random job ID.
  GET `/api/site-feasibility/jobs/{id}` returns progress then results and
  PDFs; DELETE requests stop after the active parcel. No listing endpoint.
  Results are in process memory for up to 20 minutes, up to three recent jobs;
  they are lost on restart/sleep/eviction. Download before leaving the page.
  Original uploads and filenames are not kept. No persistent queue or multi-
  worker shared state on the free single-instance deployment.
