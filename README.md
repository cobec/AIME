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

### Vertical takeoff and landing

Every new route, whether drawn or applied from Ibex, gets a climb point stacked directly above its first waypoint and a descent point directly above its last waypoint. These stacked points start 50 ft above the ground point's elevation. While the route is a draft, change **Climb/descent height** in the route details panel to adjust both, or type a specific altitude for either stacked point in the waypoint table. Dragging either stacked point moves its partner with it. Reordering or inserting rows between them stops managing that pair.

Selected saved routes show a translucent blue, 0.6 nautical mile wide protection buffer in 2D. In 3D, a blue corridor of the same width follows the route altitude and extends 500 ft above and 500 ft below it. A route needs an altitude at every waypoint to display the 3D corridor. When selected routes overlap, red marks only the shared protection area in 2D or the estimated shared corridor volume in 3D. A 2D overlap may disappear in 3D if the routes are sufficiently separated by altitude. The highlight is a planning aid, not a prediction of aircraft collisions.

### Elevation profile

While a route is selected, drawn, or edited, the footer charts the ground (from the map's world elevation), the **Flight Plan** altitude, and the ±500 ft protection corridor in nautical miles and feet. Obstacles from the Obstacles layer (FAA Digital Obstacle File) inside the route protection buffer are drawn as stems from their base to their AMSL height at their distance along the route. Red obstacles reach into the ±500 ft corridor; orange ones are below it. Hover the chart to read values and mark the matching location on the map. The chart shows at most the 2,000 tallest obstacles. Obstacle results are cached per route path (latitude and longitude only), so altitude edits and re-selecting a route don't query the layer again. The Digital Obstacle File is hosted by another ArcGIS Online organization whose request-unit quota is shared by all its users. If that service is busy or throttled, the chart still shows the ground and flight plan, says "Obstacles unavailable", and retries automatically after the delay the service suggests. Like the protection highlight, it is a planning aid, not a clearance check.

### Ibex Route Assistant

Open **Routes → Ibex Route Assistant** and describe the route. You can name airports, vertiports, fixes, NAVAIDs, or AAM fixes, or give decimal-degree coordinates. The assistant can ask for missing details or propose an ordered waypoint list. Review the coordinates, then choose **Apply as draft** in the 2D map. AIME looks up waypoint elevations and references as it does for manually drawn routes. The draft stays unsaved until you use the existing route toolbar. Review the waypoint altitudes and airspace; the assistant does not perform flight safety or clearance checks.

The assistant has read-only lookup tools for the Airports, Fixes, NAVAIDS, AAM Fixes, Vertiports, and Obstacles layers. It can search by identifier or name, list features near a point, and list obstacles within a buffer of a route (0.3 NM either side by default, matching the route protection buffer). Each reply shows the lookups it ran. Obstacle results come only from the Obstacles layer (FAA Digital Obstacle File), so they are not a complete clearance check. The server queries public layers anonymously and sends the signed-in user's ArcGIS token only to layers that require it (AAM Fixes and Vertiports).

The assistant runs on AIME's own server in `server/`, which calls Amazon Bedrock directly; it doesn't need Ibex to be running or hosted. AWS credentials stay on that server and are never sent to the browser. To run it locally:

```sh
cd server
npm ci
copy .env.example .env   # then set BEDROCK_MODEL_ID and your AWS credentials or AWS_PROFILE
npm run dev
```

Run `npm run dev` from the repository root in a second terminal; Vite proxies `/api` to the server on port 60001 (set `AIME_SERVER_PORT` if you change `PORT`). For production, run `npm run build` at the root, then `npm run build` and `npm start` in `server/`; the server hosts `dist/` (or `AIME_STATIC_DIR`) with an SPA fallback alongside `/api`. Use an IAM role with `bedrock:InvokeModel` for the configured model instead of stored keys. The `/api` endpoints are at the origin root, so subdirectory hosting needs a reverse proxy that forwards `/api` to the server.

`POST /api/route-assistant` requires the user's ArcGIS token (`Authorization: Bearer`); the server checks it with the portal and accepts only members of the `ARCGIS_ORG_URL_KEY` organization. Each user is limited to 30 requests per 10 minutes. Without the server, only the assistant is unavailable; manual routing still works.

### GitHub Pages

GitHub Pages only hosts static files, so it can't run the assistant server. Build with `npm run build:pages` and publish `dist/`. That build is served from `/AIME/`, hides the Ibex Route Assistant, and copies `index.html` to `404.html` so links like `/AIME/route-panel` load the app. Never put AWS credentials in `VITE_*` variables or the frontend build; they would be public.

## Code layout

- `src/main.tsx` and `src/App.tsx`: entry point and routes. The map page is lazy-loaded so the other routes don't load `@arcgis/core`.
- `src/components/aime-map/`: the map page shell; side panel sections and route UI live in sibling component folders.
- `src/controllers/route-workflow.controller.ts`: the framework-agnostic route create/edit/view workflow, exposed to React through `useSyncExternalStore`.
- `src/services/`: ArcGIS sign-in, map layers, route persistence (`routes.service.ts`), waypoint reference lookups, cross-section export, and the route assistant client (`ibex-route-chat.service.ts`).
- `server/`: the Express server for `/api` (route assistant via Bedrock, ArcGIS token checks) that also hosts the built app in production.

## ArcGIS and Calcite

- ArcGIS Maps SDK for JavaScript **5.2.13** (`@arcgis/core`, `@arcgis/map-components`) and Calcite **5.2.2** are bundled from npm. Import each web component you use, for example `import '@esri/calcite-components/components/calcite-button'`.
- The map and scene own their UI through slots. Controls outside the views, such as the layer list and editors, use `referenceElement`. The route elevation profile is a custom SVG chart (`src/components/route-profile/`) shared by both views.
- The cross-section export loads SheetJS (`XLSX`) from a CDN script in `index.html`.

## Smoke test

Run the route protection and elevation profile tests with Node.js 22+: `node --experimental-strip-types --test tests/route-protection-overlap.test.mjs tests/route-profile.test.mjs`.

With a signed-in test account, reload the map and confirm the sidebar shows tool labels before any interaction. Collapse the menu to check that only icons remain, then expand it again. Open Map Contents and confirm a layer legend and filter work. Switch between 2D and 3D and start and clear a measurement in each. In the Routes list, check a known test route with waypoint altitudes. Confirm its line and protection buffer appear and the elevation profile shows the **Flight Plan** line (nautical miles and feet) without needing to click the map. Pick a route that passes near obstacles and confirm they appear on the profile, that hovering one shows its OAS Number and AMSL and marks it on the map, and that obstacles reaching the ±500 ft corridor are red. Switch views with the route still selected and confirm the **Flight Plan** line remains visible. Check a second route and confirm the profile switches to it while both routes remain visible. Uncheck the active route and confirm its line, buffer, and profile disappear. Use the route's zoom action, select it on the map, and pop out the route details. Run the remaining checks in a test feature service:

- **Route protection:** With a saved route selected, confirm the flat buffer is replaced in 3D by a translucent corridor that follows a sloped leg. Use the 3D distance tool on a clear cross-section to check that the top and bottom are each 500 ft from the route. Switch back to 2D and confirm the flat buffer returns without reselecting the route.
- **Route protection overlaps:** Select two crossing routes and check that red covers only the overlap. In 3D, compare a crossing with a shared altitude band against one separated by more than 1,000 ft throughout the crossing; only the first should highlight. Deselect either route and confirm its highlights disappear while the other route stays visible.
- **Create:** Open Routes in the left panel, click **Create route**, and click at least two points on the map. The waypoint table should fill as you click, and Undo should remove the last point. Finish with a double-click, Enter, or Finish. The table should show stacked climb and descent points as the 2nd and 2nd-to-last rows, 50 ft above the first and last waypoints. Changing **Climb/descent height** should update both. Dragging the start point should keep its climb point stacked above it. The save dialog should open with Departing and Arriving filled from the first and last Ref IDs. Saving with an empty or duplicate name should be refused. Choose Keep Editing, drag a vertex, change an altitude in the table, then save. The new route should appear checked in the list.
- **Edit:** Use the route's edit action, then add, move, and delete waypoints with the row menu, or drag them on the map. An invalid value, such as latitude 95, should be outlined and block saving. Cancel and Esc should ask before discarding changes. Save the edits, reload, and confirm they persist.
- **Delete:** Use the route's delete action. A confirmation should appear, and the route should leave the list after you confirm.

