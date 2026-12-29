# AIME

AIME is a static web app. Serve the repository over HTTP(S) and open `index.html` in a modern browser with WebGL support. No build step is required. ArcGIS sign-in and protected layers require access to the configured portal; register the served app URL with the portal OAuth app before testing sign-in.

## ArcGIS and Calcite

- `index.html` loads ArcGIS Maps SDK for JavaScript **5.2.13**, which includes Calcite **5.2.2**. The two pages without maps load that same Calcite version directly. Update those version pins together.
- The map and scene own their UI through slots. Controls outside the views, such as the layer list, editors, and elevation profiles, use `reference-element`. Application code uses browser ES modules and loads ArcGIS core APIs through the CDN's `$arcgis.import()` function. Core APIs still handle layers, feature queries, geometry, and the custom route sketch workflow.

## Smoke test

With a signed-in test account, open Map Contents and confirm a layer legend and filter work. Switch between 2D and 3D and start and clear a measurement in each. In the Routes list, check and uncheck a known test route, and confirm its line and protection buffer appear and disappear together. Use the route's zoom action, then select it on the map. Check the elevation profile (nautical miles and feet) and pop out the route details. Run the remaining checks in a test feature service:

- **Create:** Open Routes in the left panel, click **Create route**, and click at least two points on the map. The waypoint table should fill as you click, and Undo should remove the last point. Finish with a double-click, Enter, or Finish. The save dialog should open with Departing and Arriving filled from the first and last Ref IDs. Saving with an empty or duplicate name should be refused. Choose Keep Editing, drag a vertex, change an altitude in the table, then save. The new route should appear checked in the list.
- **Edit:** Use the route's edit action, then add, move, and delete waypoints with the row menu, or drag them on the map. An invalid value, such as latitude 95, should be outlined and block saving. Cancel and Esc should ask before discarding changes. Save the edits, reload, and confirm they persist.
- **Delete:** Use the route's delete action. A confirmation should appear, and the route should leave the list after you confirm.

