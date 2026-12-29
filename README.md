# AIME

AIME is a React 19 + TypeScript web app built with Vite. It follows the same project conventions as Ibex: `react-router` for pages, feature folders under `src/components/`, hooks in `src/hooks/`, and service modules in `src/services/`.

## Development and deployment

Use Node.js 20.19+ on the 20.x line, or 22.12+.

```sh
npm ci
npm run dev
npm run lint
npm run build
npm run preview
```

- Open the dev server at `http://localhost:5173/index.html` (the redirect URL registered with the portal OAuth app) in a modern browser with WebGL support.
- The app has three routes: `/` (map workspace, also served at `/index.html`), `/routes`, and `/route-panel` (the pop-out route details window).
- `npm run build` type-checks the app and generates `dist/`. Deploy that directory to a static HTTP(S) host that serves `index.html` for unknown paths (an SPA fallback), so deep links like `/routes` work.
- To host under a subdirectory, build with `npm run build -- --base=/aime/`. The router uses the same base.
- ArcGIS sign-in and protected layers require access to the configured portal. Register each exact served URL with the portal OAuth app before testing sign-in. `localhost` and `127.0.0.1`, different ports, and different paths are distinct redirect URLs. Preview normally uses port 4173.

## Code layout

- `src/main.tsx` and `src/App.tsx`: entry point and routes. The map page is lazy-loaded so the other routes don't load `@arcgis/core`.
- `src/components/aime-map/`: the map page shell; side panel sections and route UI live in sibling component folders.
- `src/controllers/route-workflow.controller.ts`: the framework-agnostic route create/edit/view workflow, exposed to React through `useSyncExternalStore`.
- `src/services/`: ArcGIS sign-in, map layers, route persistence (`routes.service.ts`), waypoint reference lookups, and the cross-section export. Keep future Chat UI integration separate from the route persistence calls.

## ArcGIS and Calcite

- ArcGIS Maps SDK for JavaScript **5.2.13** (`@arcgis/core`, `@arcgis/map-components`) and Calcite **5.2.2** are bundled from npm. Import each web component you use, for example `import '@esri/calcite-components/components/calcite-button'`.
- The map and scene own their UI through slots. Controls outside the views, such as the layer list, editors, and elevation profiles, use `referenceElement`.
- The cross-section export loads SheetJS (`XLSX`) from a CDN script in `index.html`.

## Smoke test

With a signed-in test account, reload the map and confirm the sidebar shows tool labels before any interaction. Collapse the menu to check that only icons remain, then expand it again. Open Map Contents and confirm a layer legend and filter work. Switch between 2D and 3D and start and clear a measurement in each. In the Routes list, check a known test route with waypoint altitudes. Confirm its line and protection buffer appear and the elevation profile shows the **Flight Plan** line (nautical miles and feet) without needing to click the map. Switch views with the route still selected and confirm the **Flight Plan** line remains visible. Check a second route and confirm the profile switches to it while both routes remain visible. Uncheck the active route and confirm its line, buffer, and profile disappear. Use the route's zoom action, select it on the map, and pop out the route details. Run the remaining checks in a test feature service:

- **Create:** Open Routes in the left panel, click **Create route**, and click at least two points on the map. The waypoint table should fill as you click, and Undo should remove the last point. Finish with a double-click, Enter, or Finish. The save dialog should open with Departing and Arriving filled from the first and last Ref IDs. Saving with an empty or duplicate name should be refused. Choose Keep Editing, drag a vertex, change an altitude in the table, then save. The new route should appear checked in the list.
- **Edit:** Use the route's edit action, then add, move, and delete waypoints with the row menu, or drag them on the map. An invalid value, such as latitude 95, should be outlined and block saving. Cancel and Esc should ask before discarding changes. Save the edits, reload, and confirm they persist.
- **Delete:** Use the route's delete action. A confirmation should appear, and the route should leave the list after you confirm.

