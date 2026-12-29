# AIME

AIME is a Vite and TypeScript web app. It keeps the existing ArcGIS/Calcite UI; React and the Ibex Chat component are not part of this migration.

## Development and deployment

Use Node.js 20.19+ on the 20.x line, or 22.12+.

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

- Open `/index.html` on the dev server (normally `http://localhost:5173/index.html`) in a modern browser with WebGL support.
- `npm run build` type-checks the application and generates `dist/`. Deploy that entire directory to a static HTTP(S) host. All three pages (`index.html`, `routes.html`, and `route-panel.html`) are build inputs, and relative links support hosting under a subdirectory.
- ArcGIS sign-in and protected layers require access to the configured portal. Register the exact served app URL with the portal OAuth app before testing sign-in. `localhost` and `127.0.0.1`, different ports, and `/` versus `/index.html` are distinct redirect URLs. Preview normally uses port 4173.

The application entry point is `src/main.ts`, with ArcGIS configuration, routing, and the waypoint table in `src/modules/`. Keep future Chat UI integration separate from the route persistence calls in `src/modules/routing.ts`.

## ArcGIS and Calcite

- `index.html` loads ArcGIS Maps SDK for JavaScript **5.2.13**, which includes Calcite **5.2.2**. The two pages without maps load that same Calcite version directly. Update the CDN pins and corresponding npm declaration dependencies together.
- The map and scene own their UI through slots. Controls outside the views, such as the layer list, editors, and elevation profiles, use `reference-element`. ArcGIS core APIs still load through the CDN's `$arcgis.import()` function; the matching npm packages are used for type checking, not bundled.

## Smoke test

With a signed-in test account, open Map Contents and confirm a layer legend and filter work. Switch between 2D and 3D and start and clear a measurement in each. In the Routes list, check and uncheck a known test route, and confirm its line and protection buffer appear and disappear together. Use the route's zoom action, then select it on the map. Check the elevation profile (nautical miles and feet) and pop out the route details. Run the remaining checks in a test feature service:

- **Create:** Open Routes in the left panel, click **Create route**, and click at least two points on the map. The waypoint table should fill as you click, and Undo should remove the last point. Finish with a double-click, Enter, or Finish. The save dialog should open with Departing and Arriving filled from the first and last Ref IDs. Saving with an empty or duplicate name should be refused. Choose Keep Editing, drag a vertex, change an altitude in the table, then save. The new route should appear checked in the list.
- **Edit:** Use the route's edit action, then add, move, and delete waypoints with the row menu, or drag them on the map. An invalid value, such as latitude 95, should be outlined and block saving. Cancel and Esc should ask before discarding changes. Save the edits, reload, and confirm they persist.
- **Delete:** Use the route's delete action. A confirmation should appear, and the route should leave the list after you confirm.

