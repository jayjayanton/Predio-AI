# PredioAI: preliminary presentation and first real-document test

Review date: **17 November 2026**.
Footprint pilot scope updated 30 November 2026.

## What the preliminary presentation can establish

Demonstrate a preliminary Quito parcel study. Begin with a known predio or map selection, inspect the cadastral record and compare a proposed footprint with reviewed municipal evidence where available. The drawing stage can also be demonstrated independently. Verify DWG and ZIP support on the deployed API before using either in a demonstration.

The current software measures eligible drawing geometry after scale confirmation. A real-project pilot must establish how closely those measures match an independent reference. The app provides an on-screen summary, geometry exports and a preliminary findings report. During the demonstration, preview the report, add an observation and save a PDF for the owner to review.

Ask the owner and architect which drawings and IRM belong to the same site, how they distinguish the existing footprint from the proposal and where a mismatch would change their decision. Record any time savings against their observed process.

## A focused demonstration

1. Choose a question about an existing parcel, such as whether a proposed addition extends beyond its boundary.
2. Open **Mi predio** or select the site on the map. Review the parcel type and identifiers. Open **Planos y huella** (`#planos`), or start there when the demonstration uses only the fictional drawing.
3. Use **Ver plano de ejemplo** to introduce the drawing overview, zoom, layer controls and selection without an upload. The sample is a fictional dwelling. Then inspect an authorized document and show its source file, available views/layers, imported element count and source identifiers. A rectangular selection crosses drawing elements; it does not automatically define a room boundary or a construction quantity.
4. Open **Medidas**. For the fictional **Área de ejemplo** boundary, apply centimetres and check the expected 13.72 m perimeter and 10.7848 m² area. For a real model, review and explicitly confirm its units or calibrate one eligible line against an independently known length. Show that a different selection recalculates the result, while an open or ambiguous boundary has no area. Then open **Resumen documental** to distinguish document evidence from these browser-local calculations.
5. Keep the fictional **Área de ejemplo** boundary selected. In **Medidas**, choose **cm** and click **Aplicar unidad**, then open **Ilustración 3D**. The initial 2.6 m height and absent roof are example assumptions. Choose another height or a flat/gable roof, then click **Actualizar ilustración**. Compare **Vista 3D**, **Frente ilustrativo**, **Lado ilustrativo** and **Planta**. Explain that the base comes from the selected exterior geometry and applied scale; front/side are hypothetical projections, not sections found in a source file. Use **Volver al plano fuente** to return to the selected drawing.
6. With an authorized ZIP, show its folder paths and select another supported drawing. Explain that only the selected file is inspected, each view needs its own scale, and no floor count or relationship between files is inferred. If a selected drawing fails, show that the inventory remains available for another selection.
7. On the authorized case, declare the existing footprint, place it on the matching parcel and review an extension using the corresponding IRM. On the fictional drawing, show the local footprint and explain why parcel-dependent checks remain pending.
8. Ask the reviewer to choose one real case for the next measurement milestone.

During the measurement demonstration, show the selected/compatible/excluded counts and use **Volver al plano** to resume selection without losing the applied scale. For a hatch with nested contours, select its source boundary and compare the area after hole deductions and the perimeter including inner edges. Reimport the file to obtain the grouped source boundaries; previously loaded results retain their earlier representation.

For a floor hatch interrupted by furniture graphics, use **Área de contorno** and click inside its closed source boundary. Check the highlighted exterior against the original drawing, then compare **Solo contorno exterior** with **Trazado CAD con recortes**. A graphic mask is not automatically a physical floor opening. Confirm the CAD coordinate unit, including any mismatch warning; displayed measurements remain in m and m². A printed area label can be compared with the geometric result but never supplies that result.

The illustrative controls accept height **0.3–12 m**, with **2.6 m** as the initial example. Roof choices are none, flat or gable; a gable uses an assumed **1–60°** pitch and an X- or Y-aligned ridge. For a gable, entered height means eaves height. The illustration follows the selected outside contour and explicitly ignores internal cutouts; it does not reconstruct interior walls, openings, additional storeys or an actual roof. Assumptions apply only after **Actualizar ilustración** and reset when the contour, view, drawing or scale changes.

For ZIP demonstrations, use a package no larger than **30 MiB**, with each supported drawing at most **15 MiB**, at most **100 supported drawings / 1,000 entries**, and at most **150 MiB** advertised uncompressed content. Nested archives and unsupported files are skipped; unsafe, encrypted or excessive-expansion packages are rejected. Files are inspected separately without automatic xref assembly. Package contents and illustrations are not saved as permanent projects. Reloading requires choosing the ZIP again.

## What to request for the first real test

Ask the owner/architect for an authorized vector PDF, DXF or DWG showing the ground footprint of one Quito building. DWG can be submitted directly once the server converter is deployed. Retain the original and any independently exported PDF/DXF for comparison. Remove unrelated personal information and retain the revision date. Confirm whether the drawing describes existing conditions or a proposal.

Ask for related floor plans, actual sections, elevations and roof drawings if available. They may be in one CAD file, several layouts or separate files; a ZIP is an optional way to deliver a set while preserving folders. A section marker does not contain the profile it references. Verify the actual content of each selected document instead of assuming that every file or layer corresponds to a floor. Missing heights and roof details remain unknown even when an illustrative volume can be shown.

Gather a small set of independently checked dimensions and a reference area from the responsible architect or a site measurement. Record whether the drawing reflects the current building. If possible, obtain both a PDF and a DXF export of the same drawing to compare how units and geometry survive conversion.

For the first case, prefer a clearly identifiable **ground-floor footprint** with at least two independently checked dimensions and a matching parcel/IRM. Record any courtyard or void and the area convention used by the reviewer.

## Validation sequence

| Check | Evidence needed | Result to record |
| --- | --- | --- |
| Document ingestion | Real authorized PDF/DXF/DWG; source/revision | Opens, conversion notices, partial extraction or rejection, with reasons |
| ZIP package switching | Authorized files with distinct folder paths; one deliberately unusable synthetic member for a software demo | Correct selected source, recoverable member failure, cleared prior geometry/scale, no automatic xref assembly |
| Source fidelity | Original drawing beside extracted geometry | Missing/duplicated lines, transformed blocks, curves, hidden layers or page issues |
| Scale and units | CAD units plus dimension annotations or another independent reference | Verified, conflicting or unknown; never infer metres from screen pixels |
| Selected footprint | Reviewer-confirmed exterior and any valid interior holes | Source elements, area convention, perimeter and area |
| Measurement milestone | Implemented deterministic area calculation and independently checked reference | Absolute error and percentage error, plus unresolved inputs |
| Illustrative volume | Selected exterior contour, applied scale and explicitly entered assumptions | Base follows the selected contour; height/roof remain labelled assumptions; front/side are not source sections |
| Correction milestone | Deliberate correction to a boundary/dimension | Dependent quantities invalidated and recalculated from the corrected version |
| Live setback feedback | Linked parcel, reviewed applicable IRM, classified boundaries and confirmed placement | An extension is red below the minimum, amber at equality, and pending without reviewed evidence; an existing conflict does not transfer to a separate extension |
| Setback editing and stale evidence | A canceled polygon/vertex gesture, changed scale/origin, replacement IRM and changed placement | Draft warnings appear without committing geometry; canceled geometry disappears; obsolete reference data cannot retain a passing status |
| Printed findings report | Available cadastral and drawing figures, pending evidence and one reviewer observation | Save the PDF and ask a second reader to identify the parcel, explain the source of each figure and name what still needs review |

Today's viewer supports ingestion, inspection, explicit scale confirmation and geometric length/area calculations for eligible selections. The original real-DWG trial exposed the old 3,000-element display cutoff; the expanded importer retains supported blocks, curves, hatches, text and dimension components within whole-import limits. The overview and detail share imported data and are not an independent fidelity check. Compare them with the original CAD application or an independent export, retaining conversion and omission warnings. Unit confirmation and arithmetic checks do not establish physical measurement accuracy. Validate reference dimensions, architectural interpretation, reviewed corrections and the findings retained in the printed report against the pilot case. Agree an acceptable error tolerance with the intended professional user **before** evaluating results; do not invent a universal construction tolerance.

Record the baseline manual workflow time, inspection/correction time and any additional visit required. One successful document establishes a case result, not performance across all Quito drawings. Test a second independent drawing before broadening claims.

## Presentation versus release

| Stage | Readiness condition |
| --- | --- |
| Preliminary discussion/demo | Honest scope, working navigation and visible failure states; real-document validation status explained |
| Supervised geometry pilot | Authorized real documents can be inspected and limitations are recorded |
| Measurement pilot | Units, dimensions and outputs checked against independent references; corrections and provenance work |
| Commercial rollout | Validated intended use, suitable hosting, chosen public identity, operational support and appropriate document/access handling |

The existing project URL can support the preliminary discussion. Before buying a domain, resolve the name choice: `predio.ai` is already an active business using PredioAI, and `predioai.com` redirects to it. Registrar checks on the review date showed `predioplan.com` and `planopredio.com` available at standard pricing; availability is temporary and no name change or registration has been made. See the [deployment guide](../DEPLOYMENT.md) for the separate hosting and domain steps.

Sources for the naming/hosting decision: [existing PredioAI business](https://predio.ai/), [Porkbun domain search and pricing](https://porkbun.com/products/domains/com), [GitHub Pages terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#pages), [Render static hosting](https://render.com/docs/static-sites).
