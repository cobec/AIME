# AIME

AIME is a static web app. Serve the repository over HTTP(S) and open `index.html` in a modern browser with WebGL support. No build step is required. ArcGIS sign-in and protected layers require access to the configured portal; register the served app URL with the portal OAuth app before testing sign-in.

## ArcGIS and Calcite

- `index.html` loads ArcGIS Maps SDK for JavaScript **5.2.13**, which includes Calcite **5.2.2**. The two pages without maps load that same Calcite version directly. Update those version pins together.
- The map and scene own their UI through slots. Controls outside the views, such as the layer list, editors, and elevation profiles, use `reference-element`. Application code uses browser ES modules and loads ArcGIS core APIs through the CDN's `$arcgis.import()` function. Core APIs still handle layers, feature queries, geometry, and the custom route sketch workflow.

## Smoke test

With a signed-in test account, open Map Contents and confirm a layer legend and filter work. Switch between 2D and 3D and start and clear a measurement in each. Select and deselect a known test route and check that its line and protection buffer appear and disappear together. Select it on the map, check the elevation profile (nautical miles and feet), and pop out the route details. In a test feature service, confirm that a two-waypoint route can be saved from the dialog and that edits persist after reloading.
