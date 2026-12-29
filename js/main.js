/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { map, layers, graphicsLayers } from "./modules/layers.js";
import { mapElement, mapView, sceneElement, sceneReady } from "./modules/mapConfiguration.js";
import { elevationProfile, elevationProfile3D, setProfileChartVisible } from "./modules/elevationProfile.js";
import * as routing from "./modules/routing.js";
import { notify, confirmAction, errorMessage } from "./modules/notifications.js";
import { WaypointTable, toLngLat } from "./modules/waypointTable.js";

const [Graphic, uniqueValues, SketchViewModel, Polyline, Point, Basemap, GraphicsLayer] = await $arcgis.import([
    "@arcgis/core/Graphic.js",
    "@arcgis/core/smartMapping/statistics/uniqueValues.js",
    "@arcgis/core/widgets/Sketch/SketchViewModel.js",
    "@arcgis/core/geometry/Polyline.js",
    "@arcgis/core/geometry/Point.js",
    "@arcgis/core/Basemap.js",
    "@arcgis/core/layers/GraphicsLayer.js"
]);

await Promise.all([
    "arcgis-layer-list", "arcgis-legend", "arcgis-editor", "arcgis-sketch",
    "arcgis-distance-measurement-2d", "arcgis-area-measurement-2d",
    "arcgis-direct-line-measurement-3d", "arcgis-area-measurement-3d",
    "calcite-list", "calcite-action", "calcite-panel", "calcite-shell-panel"
].map((tag) => customElements.whenDefined(tag)));

function initializeApplication() {
        const {
            fixesLyr, uamFixes: uamFixLyr, navaidsLyr, existingRoutesLyr, airportsLyr,
            classAirspaceLyr, vertiportsLyr, adsbTracks,
            LARoutesLyr: swimTraffic
        } = layers;
        const { pointGraphicsLyr, routeEditGraphicLyr } = graphicsLayers;
        let activeView = mapView;
        let activeViewElement = mapElement;

        routing.populateExistingRoutes([]);

        //#region Layer Filters

        function bindLayerFilter(layer, fieldSelect, valueSelect, toggle) {
            async function applyFilter() {
                const field = fieldSelect.value;
                const values = [valueSelect.value].flat().filter((value) => value !== "" && value != null);
                const where = toggle.checked && field && values.length
                    ? `${field} IN (${values.map((value) => `'${String(value).replaceAll("'", "''")}'`).join(",")})`
                    : "1=1";
                try {
                    const layerView = await activeView.whenLayerView(layer);
                    layerView.filter = { where };
                } catch (error) {
                    console.error(`Could not filter ${layer.title}:`, error);
                }
            }

            fieldSelect.addEventListener("calciteComboboxChange", async () => {
                const field = fieldSelect.value;
                valueSelect.replaceChildren();
                await applyFilter();
                if (!field) {
                    return;
                }
                try {
                    const { uniqueValueInfos } = await uniqueValues({ layer, field });
                    if (field !== fieldSelect.value) {
                        return;
                    }
                    const values = uniqueValueInfos.map(({ value }) => value).filter((value) => value != null).sort();
                    valueSelect.replaceChildren(...values.map((value) => {
                        const item = document.createElement("calcite-combobox-item");
                        item.setAttribute("label", value);
                        item.setAttribute("value", value);
                        return item;
                    }));
                } catch (error) {
                    console.error(`Could not load filter values for ${layer.title}:`, error);
                }
            });
            valueSelect.addEventListener("calciteComboboxChange", applyFilter);
            toggle.addEventListener("calciteSwitchChange", applyFilter);
        }

        let routeSelection = document.createElement("calcite-combobox");
        routeSelection.setAttribute("id", "route-filter-value");
        routeSelection.setAttribute("placeholder", "Filter Value");
        routeSelection.setAttribute("max-items", "5");
        routeSelection.setAttribute("scale", "s");
        let routeSwitchLabel = document.createElement("calcite-label");
        routeSwitchLabel.setAttribute("layout", "inline");
        let routeSwitch = document.createElement("calcite-switch");
        routeSwitch.setAttribute("class", "filter-switch");
        routeSwitch.setAttribute("id", "route-filter-switch");
        routeSwitchLabel.appendChild(routeSwitch);
        let routeFilterNode = [routeSelection, routeSwitchLabel]

        // Airports Filter
        let airportFieldSelect = document.createElement("calcite-combobox");
        airportFieldSelect.setAttribute("id", "airport-field-select");
        airportFieldSelect.setAttribute("class", "filter-field-dropdown");
        airportFieldSelect.setAttribute("scale", "s");
        airportFieldSelect.setAttribute("placeholder", "Select a field");
        airportFieldSelect.setAttribute("selection-mode", "single");
        airportFieldSelect.setAttribute("max-items", "3");
        let airportFieldType = document.createElement("calcite-combobox-item");
        airportFieldType.setAttribute("value", "SITE_TYPE_CODE");
        airportFieldType.setAttribute("label", "Type");
        let airportFieldState = document.createElement("calcite-combobox-item");
        airportFieldState.setAttribute("value", "STATE_CODE");
        airportFieldState.setAttribute("label", "State");
        airportFieldSelect.appendChild(airportFieldType);
        airportFieldSelect.appendChild(airportFieldState);
        let airportFilterValue = document.createElement("calcite-combobox");
        airportFilterValue.setAttribute("id", "airport-filter-value");
        airportFilterValue.setAttribute("scale", "s");
        airportFilterValue.setAttribute("placeholder", "Filter Value");
        airportFilterValue.setAttribute("max-items", "3");
        let airportSwitchLabel = document.createElement("calcite-label");
        airportSwitchLabel.setAttribute("layout", "inline");
        let airportSwitch = document.createElement("calcite-switch");
        airportSwitch.setAttribute("class", "filter-switch");
        airportSwitch.setAttribute("id", "airport-filter-switch");
        airportSwitchLabel.appendChild(airportSwitch);
        let airportFilterNode = [airportFieldSelect, airportFilterValue, airportSwitchLabel];

        bindLayerFilter(airportsLyr, airportFieldSelect, airportFilterValue, airportSwitch);

        // Airspace Filter
        let airspaceFieldSelect = document.createElement("calcite-combobox");
        airspaceFieldSelect.setAttribute("id", "airspace-field-select");
        airspaceFieldSelect.setAttribute("class", "filter-field-dropdown");
        airspaceFieldSelect.setAttribute("scale", "s");
        airspaceFieldSelect.setAttribute("placeholder", "Select a field");
        airspaceFieldSelect.setAttribute("selection-mode", "single");
        airspaceFieldSelect.setAttribute("max-items", "3");
        let airspaceFieldClass = document.createElement("calcite-combobox-item");
        airspaceFieldClass.setAttribute("value", "CLASS");
        airspaceFieldClass.setAttribute("label", "Class");
        airspaceFieldSelect.appendChild(airspaceFieldClass)
        let airspaceFilterValue = document.createElement("calcite-combobox");
        airspaceFilterValue.setAttribute("id", "airspace-filter-value");
        airspaceFilterValue.setAttribute("scale", "s");
        airspaceFilterValue.setAttribute("placeholder", "Filter Value");
        airspaceFilterValue.setAttribute("max-items", "3");
        let airspaceSwitchLabel = document.createElement("calcite-label");
        airspaceSwitchLabel.setAttribute("layout", "inline");
        let airspaceSwitch = document.createElement("calcite-switch");
        airspaceSwitch.setAttribute("class", "filter-switch");
        airspaceSwitch.setAttribute("id", "airspace-filter-switch");
        airspaceSwitchLabel.appendChild(airspaceSwitch);
        let airspaceFilterNode = [airspaceFieldSelect, airspaceFilterValue, airspaceSwitchLabel];

        bindLayerFilter(classAirspaceLyr, airspaceFieldSelect, airspaceFilterValue, airspaceSwitch);

        // Fixes Filter
        let fixesFieldSelect = document.createElement("calcite-combobox");
        fixesFieldSelect.setAttribute("id", "fixes-field-select");
        fixesFieldSelect.setAttribute("class", "filter-field-dropdown");
        fixesFieldSelect.setAttribute("scale", "s");
        fixesFieldSelect.setAttribute("placeholder", "Select a field");
        fixesFieldSelect.setAttribute("selection-mode", "single");
        fixesFieldSelect.setAttribute("max-items", "3");
        let fixesFilterValue = document.createElement("calcite-combobox");
        fixesFilterValue.setAttribute("id", "fixes-filter-value");
        fixesFilterValue.setAttribute("scale", "s");
        fixesFilterValue.setAttribute("placeholder", "Filter Value");
        fixesFilterValue.setAttribute("max-items", "3");
        let fixesSwitchLabel = document.createElement("calcite-label");
        fixesSwitchLabel.setAttribute("layout", "inline");
        let fixesSwitch = document.createElement("calcite-switch");
        fixesSwitch.setAttribute("class", "filter-switch");
        fixesSwitch.setAttribute("id", "fixes-filter-switch");
        fixesSwitchLabel.appendChild(fixesSwitch);
        let fixesFilterNode = [fixesFieldSelect, fixesFilterValue, fixesSwitchLabel];

        // NAVAIDS Filter
        let navaidsFieldSelect = document.createElement("calcite-combobox");
        navaidsFieldSelect.setAttribute("id", "navaids-field-select");
        navaidsFieldSelect.setAttribute("class", "filter-field-dropdown");
        navaidsFieldSelect.setAttribute("scale", "s");
        navaidsFieldSelect.setAttribute("placeholder", "Select a field");
        navaidsFieldSelect.setAttribute("selection-mode", "single");
        navaidsFieldSelect.setAttribute("max-items", "3");
        let navaidsFieldClass = document.createElement("calcite-combobox-item");
        navaidsFieldClass.setAttribute("value", "CLASS_TXT");
        navaidsFieldClass.setAttribute("label", "Class");
        navaidsFieldSelect.appendChild(navaidsFieldClass)
        let navaidsFilterValue = document.createElement("calcite-combobox");
        navaidsFilterValue.setAttribute("id", "navaids-filter-value");
        navaidsFilterValue.setAttribute("scale", "s");
        navaidsFilterValue.setAttribute("placeholder", "Filter Value");
        navaidsFilterValue.setAttribute("max-items", "3");
        let navaidsSwitchLabel = document.createElement("calcite-label");
        navaidsSwitchLabel.setAttribute("layout", "inline");
        let navaidsSwitch = document.createElement("calcite-switch");
        navaidsSwitch.setAttribute("class", "filter-switch");
        navaidsSwitch.setAttribute("id", "navaids-filter-switch");
        navaidsSwitchLabel.appendChild(navaidsSwitch);
        let navaidsFilterNode = [navaidsFieldSelect, navaidsFilterValue, navaidsSwitchLabel];

        bindLayerFilter(navaidsLyr, navaidsFieldSelect, navaidsFilterValue, navaidsSwitch);

        //#endregion
    
        //#region Map Widgets

        // After map load, create a customized Layer List widget
        // Place in left pane layer-list div
        // Add custom actions for legend and item details
        const layerList = document.getElementById("layer-list");
        function createLayerLegend(layer) {
            const legend = document.createElement("arcgis-legend");
            legend.referenceElement = layerList.referenceElement;
            legend.layerInfos = [{ layer }];
            return legend;
        }

        layerList.listItemCreatedFunction = (event) => {
                    const item = event.item;
                    if (item.layer.url != null) {
                        item.actionsSections = [
                            [
                                {
                                    title: "Legend",
                                    icon: "legend",
                                    id: "item-legend"
                                },
                                {
                                    title: "Filter",
                                    icon: "filter",
                                    id: "item-filter"
                                },
                                {
                                    title: "Item Details",
                                    icon: "information",
                                    id: "item-details"
                                }
                            ]
                        ]
                    };

                    if (item.layer.type != "group") {
                        item.panel = {
                            icon: "legend",
                            content: createLayerLegend(item.layer),
                            open: false
                        };
                    }
        };

        layerList.addEventListener("arcgisTriggerAction", ({ detail: event }) => {
                const id = event.action.id;
                if (id === "item-details") {
                    window.open(event.item.layer.url);
                } else if (id === "item-legend") {
                    event.item.panel.content = createLayerLegend(event.item.layer);
                    event.item.panel.icon = "legend"
                } else if (id === "item-filter") {
                    event.item.panel.icon = "filter"
                    if (event.item.title == "Existing Routes") {
                        event.item.panel.content = routeFilterNode;
                    } else if (event.item.title == "Class Airspace") {
                        event.item.panel.content = airspaceFilterNode;
                    } else if (event.item.title == "Airports") {
                        event.item.panel.content = airportFilterNode;
                    } else if (event.item.title == "Designated Points") {
                        event.item.panel.content = fixesFilterNode;
                    } else if (event.item.title == "NAVAIDS") {
                        event.item.panel.content = navaidsFilterNode;
                    } 
                }
        });

        Object.assign(document.getElementById("fix-edit-form"), {
            layerInfos: [
                {
                    layer: vertiportsLyr,
                    enabled: false
                },
                {
                    layer: uamFixLyr,
                    enabled: true,
                    attachmentsOnCreateEnabled: false,
                    attachmentsOnUpdateEnabled: false
                }
            ],
            tooltipOptions: {
                enabled: true,
                visibleElements: {
                    elevation: false
                }
            }
        });

        Object.assign(document.getElementById("vertiport-edit-form"), {
            layerInfos: [
                {
                    layer: uamFixLyr,
                    enabled: false
                },
                {
                    layer: vertiportsLyr,
                    enabled: true,
                    attachmentsOnCreateEnabled: false,
                    attachmentsOnUpdateEnabled: false
                }
            ],
            tooltipOptions: {
                enabled: true,
                visibleElements: {
                    elevation: false
                }
            }
        });

        const measurementsToolbar = document.getElementById("measurements-toolbar");
        const measurementButtons = {
            distance: document.getElementById("distance-measure"),
            area: document.getElementById("area-measure")
        };
        let activeMeasurement;
        let measurementOperation = Promise.resolve();

        function useMeasurement(tool) {
            measurementOperation = measurementOperation.then(async () => {
                if (activeMeasurement) {
                    await activeMeasurement.clear();
                    activeMeasurement.hidden = true;
                    activeMeasurement = undefined;
                }
                for (const [name, button] of Object.entries(measurementButtons)) {
                    button.active = name === tool;
                }
                if (tool) {
                    activeMeasurement = document.getElementById(`${tool}-${activeView.type}`);
                    activeMeasurement.hidden = false;
                    await activeMeasurement.start();
                }
            }).catch((error) => console.error("Could not change the measurement tool:", error));
            return measurementOperation;
        }

        for (const [tool, button] of Object.entries(measurementButtons)) {
            button.addEventListener("click", () => useMeasurement(tool));
        }
        document.getElementById("clear-measure").addEventListener("click", () => useMeasurement());

        //#endregion

        //#region Pointer Hover X/Y/Z Coordinates

        mapView.on("pointer-move", (move) => {
            const coordinates = mapView.toMap(move);
            if (coordinates) {
                $("#pointer-coords").text(`Lat: ${coordinates.latitude}  Long: ${coordinates.longitude}`);
            }
        });

        //#endregion

        //#region 2D/3D Conversion

        $("#btn2d").on("click", () => switchView(mapElement));
        $("#btn3d").on("click", () => switchView(sceneElement));
        let switchingView = false;

        async function switchView(nextElement) {
            if (switchingView || nextElement === activeViewElement) {
                return;
            }
            switchingView = true;
            if (!(await leaveCurrentRoute())) {
                switchingView = false;
                return;
            }
            nextElement.classList.add("activating-view");
            nextElement.classList.remove("inactive-view");
            try {
                const is3D = nextElement === sceneElement;
                const nextView = is3D ? await sceneReady : mapView;
                await useMeasurement();
                await activeViewElement.closePopup();
                nextView.viewpoint = activeView.viewpoint.clone();

                map.basemap = is3D ? new Basemap({
                    portalItem: { id: "0560e29930dc4d5ebeb58c635c0909c9" }
                }) : "dark-gray-vector";
                if (is3D) {
                    to3DSymbology();
                } else {
                    to2DSymbology();
                }

                const sourceProfile = is3D ? elevationProfile : elevationProfile3D;
                const targetProfile = is3D ? elevationProfile3D : elevationProfile;
                targetProfile.geometry = sourceProfile.geometry;
                sourceProfile.hidden = true;

                activeViewElement.classList.add("inactive-view");
                activeViewElement.inert = true;
                nextElement.inert = false;
                setProfileChartVisible(targetProfile, !sourceProfile.hideChart);
                nextElement.append(measurementsToolbar);
                layerList.referenceElement = nextElement;
                document.getElementById("create-route").disabled = is3D;
                document.getElementById("create-route-hint").hidden = is3D;
                document.getElementById("create-route-3d-hint").hidden = !is3D;
                activeViewElement = nextElement;
                activeView = nextView;
            } catch (error) {
                nextElement.classList.add("inactive-view");
                console.error("Could not switch the ArcGIS view:", error);
            } finally {
                nextElement.classList.remove("activating-view");
                switchingView = false;
            }
        }

        function to2DSymbology () {
            classAirspaceLyr.renderer = {
                type: "unique-value",
                field: "CLASS",
                uniqueValueInfos: [
                    {
                        value: "C",
                        symbol: {
                            type: "simple-fill",
                            style: "none",
                            outline: {
                                color: [70,90,250,1],
                                width: "1px"
                            }
                        }
                    },
                    {
                        value: "D",
                        symbol: {
                            type: "simple-fill",
                            style: "none",
                            outline: {
                                color: [193,0,100,1],
                                width: "1px"
                            }
                        }  
                    }
                ],
                symbol: {
                    type: "simple-fill",
                    style: "none",
                    outline: {
                        color: [0,0,0,1],
                        width: "1px"
                    }
                }
            };
        }

        function to3DSymbology () {
            classAirspaceLyr.elevationInfo = {
                mode: "absolute-height",
                featureExpressionInfo: {
                    expression: "Number($feature.LOWER_VAL)"
                },
                unit: "us-feet"
            };

            classAirspaceLyr.renderer = {
                type: "unique-value",
                field: "CLASS",
                uniqueValueInfos: [
                    {
                        value: "C",
                        symbol: {
                            type: "polygon-3d",
                            symbolLayers: [
                                {
                                    type: "extrude",
                                    material: { color: [70,90,250,0.10] },
                                    edges: {
                                        type: "solid",
                                        color: [50,50,50,0.25]
                                    }
                                }
                            ]
                        }
                    },
                    {
                        value: "D",
                        symbol: {
                            type: "polygon-3d",
                            symbolLayers: [
                                {
                                    type: "extrude",
                                    material: { color: [193,0,100,0.10] },
                                    edges: {
                                        type: "solid",
                                        color: [50,50,50,0.25]
                                    }
                                }
                            ]
                        }
                    }
                ],
                visualVariables: [
                    {
                        type: "size",
                        valueExpression: "Number($feature.UPPER_VAL) - Number($feature.LOWER_VAL)",
                        units: "feet"
                    }
                ]
            };
        }

        //#endregion

        //#region Airspace Cross-Section
        const airspaceWindow = new GraphicsLayer({
            title: "Airspace Window"
        });
        map.layers.add(airspaceWindow);

        const windowSketch = document.getElementById("cross-section-sketch");
        Object.assign(windowSketch, {
            layer: airspaceWindow,
            availableCreateTools: ["polygon"],
            defaultCreateOptions: { hasZ: true },
            snappingOptions: {
                enabled: true,
                selfEnabled: false,
                featureSources: [{ layer: classAirspaceLyr }]
            },
            tooltipOptions: { enabled: true },
            labelOptions: { enabled: true }
        });
        $("#create-cross-section").on("click", async () => {
            if (activeViewElement !== sceneElement) {
                await switchView(sceneElement);
            }
            if (activeViewElement === sceneElement) {
                windowSketch.hidden = false;
            }
        });
        windowSketch.addEventListener("arcgisCreate", ({ detail }) => {
            if (detail.state === "complete") {
                intersectingFlights(detail.graphic.geometry).then((count) => {
                    notify("success", "Cross-section exported", `${count} intersecting flight${count === 1 ? "" : "s"} saved to intersecting_flights.xlsx.`);
                }, (error) => {
                    console.error("Could not calculate the airspace cross-section:", error);
                    notify("danger", "Could not calculate the cross-section", errorMessage(error));
                });
            }
        });

        async function intersectingFlights(windowGeometry) {
            let query = {
                geometry: windowGeometry,
                spatialRelationship: "intersects",
                outFields: ["*"],
                returnGeometry: false
            }

            let swimIntersect = await querySWIM(query);
            let adsbIntersect = await queryADSB(query);
            console.log("SWIM:", swimIntersect);
            console.log("ADSB:", adsbIntersect);

            let intersectingFlights = [...swimIntersect, ...adsbIntersect];

            console.log(intersectingFlights);

            const worksheetData = intersectingFlights.map((flight) => ({
                ...flight.attributes
            }));

            const worksheet = XLSX.utils.json_to_sheet(worksheetData);
            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, worksheet, "Intersecting Flight");

            XLSX.writeFile(workbook, "intersecting_flights.xlsx");
            return intersectingFlights.length;
        }

        async function querySWIM(query) {
            let results = await swimTraffic.queryFeatures(query);
            console.log(results);
            let intersectingFlights = results.features.map((feature) => ({
                attributes: {
                    aircraft_id: feature.attributes.aircraft_id,
                    callsign: "",
                    aircraft_model: feature.attributes.aircraft_model,
                    airline: feature.attributes.airline,
                    departure_apt: feature.attributes.departure_point_airport,
                    arrival_apt: feature.attributes.arrival_point_airport,
                    data_source: "SWIM"
                }
            }));
            return intersectingFlights;
        }

        async function queryADSB(query) {
            const results = await adsbTracks.queryFeatures(query);
            return results.features.map((feature) => ({
                attributes: {
                    aircraft_id: feature.attributes.hex.toUpperCase(),
                    callsign: feature.attributes.START_flight,
                    aircraft_model: feature.attributes.START_t,
                    airline: "",
                    departure_apt: "",
                    arrival_apt: "",
                    data_source: feature.attributes.START_type.toUpperCase()
                }
            }));
        }

        //#endregion

        //#region Fix and Vertiport Forms

        // Open Fix Creator Widget
        $("#create-fix").on("click", () => {
            document.getElementById("fix-edit-form").hidden = false;
            mapElement.closePopup();
        });

        // Close Fix Creator Widget
        // logic for when a fix is created or some way to reset the dropdown and hide the widget

        // Open Vertiport Creator Widget
        $("#create-vertiport").on("click", () => {
            document.getElementById("vertiport-edit-form").hidden = false;
            mapElement.closePopup();
        });

        // Close Vertiport Creator Widget
        // logic for when a fix is created or some way to reset the dropdown and hide the widget
        //#endregion

        //#region Route Workflow

        // session.mode is one of:
        //   "none"  - no route is active and the details panel is hidden
        //   "view"  - an existing route is selected and shown read-only
        //   "draw"  - a new route line is being sketched on the map
        //   "draft" - the new line is complete but unsaved; it can be reshaped and saved
        //   "edit"  - an existing route is being reshaped and its attributes edited
        const session = {
            mode: "none",
            points: [],
            redo: [],
            graphic: undefined,
            color: undefined,
            dirty: false,
            reshape: undefined
        };
        let routePanelPoppedOut = false;

        const routeList = document.getElementById("existing-routes");
        const routePanel = document.getElementById("panel-end");
        const routeDetailsPanel = document.getElementById("route-details-panel");
        const routeToolbar = document.getElementById("route-toolbar");
        const routeHint = document.getElementById("route-hint");
        const undoButton = document.getElementById("undo-vertex");
        const finishButton = document.getElementById("complete-route");
        const saveDraftButton = document.getElementById("save");
        const saveDialog = document.getElementById("route-save-modal");
        const routeNameInput = document.getElementById("route-name");
        const routeDepInput = document.getElementById("route-dep");
        const routeArrInput = document.getElementById("route-arr");
        const routeColorPicker = document.getElementById("route-color");
        const routeColors = ["#00C5FF", "#FF9F1C", "#7BD389", "#FF5C8A", "#FFE066", "#B388FF"];

        const waypointTable = new WaypointTable(document.getElementById("waypoint-table"), {
            onChange: handleTableChange
        });

        const snappingOptions = {
            enabled: true,
            featureSources: [navaidsLyr, fixesLyr, airportsLyr, vertiportsLyr, uamFixLyr].map((layer) => ({ layer, enabled: true }))
        };

        const routeUpdateOptions = {
            tool: "reshape",
            enableZ: true,
            enableScaling: false,
            enableRotation: false,
            toggleToolOnClick: false,
            reshapeOptions: { shapeOperation: "none" }
        };

        function isCreating() {
            return session.mode === "draw" || session.mode === "draft";
        }

        function draftSymbol(color) {
            return { type: "simple-line", color, width: "3", style: "short-dash" };
        }

        function routePolyline(points) {
            return new Polyline({
                hasZ: true,
                spatialReference: mapView.spatialReference,
                paths: [points.map(({ x, y, z }) => [x, y, z])]
            });
        }

        function setProfiles(geometry, visible) {
            for (const profile of [elevationProfile, elevationProfile3D]) {
                profile.geometry = geometry;
                setProfileChartVisible(profile, visible);
            }
        }

        function updateRouteUI() {
            const { mode } = session;
            const creating = isCreating();
            const routeName = session.graphic?.attributes.route_name;

            routePanel.hidden = mode === "none" || routePanelPoppedOut;
            routeDetailsPanel.closed = false;
            routeDetailsPanel.heading = creating ? "New route"
                : mode === "edit" ? `Editing: ${routeName}`
                : routeName ?? "Route details";
            document.getElementById("edit-form").hidden = creating;
            document.getElementById("button-row").hidden = mode !== "edit";
            document.getElementById("display-color-button").disabled = mode !== "edit";
            document.getElementById("depart-fac").readOnly = mode !== "edit";
            document.getElementById("arrive-fac").readOnly = mode !== "edit";

            routeToolbar.hidden = !creating;
            undoButton.disabled = mode !== "draw" || !session.points.length;
            finishButton.hidden = mode !== "draw";
            finishButton.disabled = session.points.length < 2;
            saveDraftButton.hidden = mode !== "draft";
            routeHint.textContent = mode === "draw"
                ? "Click the map to add waypoints. Double-click or press Enter to finish. Press Esc to cancel."
                : "Drag vertices or edit the waypoint table, then click Save.";

            // Popups would interrupt sketching and drop unsaved edits, so they're off while a route is being changed.
            const popupsDisabled = mode !== "none" && mode !== "view";
            mapElement.popupDisabled = popupsDisabled;
            sceneElement.popupDisabled = popupsDisabled;

            updatePopupContent();
        }

        function refreshWaypoints() {
            waypointTable.render();
            setProfiles(session.points.length >= 2 ? routePolyline(session.points) : null, true);
            updateRouteUI();
        }

        function handleTableChange() {
            session.dirty = true;
            if (session.reshape) {
                applyPointsToReshapeGraphic();
            }
            setProfiles(routePolyline(session.points), true);
            updateRouteUI();
        }

        //#endregion

        //#region Waypoint Lookups

        const referenceSources = [
            [fixesLyr, "FIX_ID"],
            [navaidsLyr, "NAV_ID"],
            [airportsLyr, "ARPT_ID"],
            [vertiportsLyr, "Name"],
            [uamFixLyr, "fix_id"]
        ];

        // Returns the ID of the first fix, NAVAID, airport, vertiport, or AAM fix within 50 ft of the point.
        async function findReferenceId(geometry) {
            const query = {
                geometry,
                distance: 50,
                units: "feet",
                spatialRelationship: "intersects",
                returnGeometry: false
            };
            const results = await Promise.allSettled(
                referenceSources.map(([layer, field]) => layer.queryFeatures({ ...query, outFields: [field] }))
            );
            for (const [index, result] of results.entries()) {
                const [layer, field] = referenceSources[index];
                if (result.status === "rejected") {
                    console.warn(`Could not search ${layer.title} for a waypoint reference:`, result.reason);
                } else if (result.value.features.length) {
                    return result.value.features[0].attributes[field] ?? "";
                }
            }
            return "";
        }

        function createWaypoint([x, y, z], { queryElevation }) {
            const point = { x, y, z: z ?? 0, ref: "" };
            const geometry = new Point({ x, y, spatialReference: mapView.spatialReference });
            let elevationChanged = false;
            point.ready = Promise.all([
                queryElevation && map.ground.queryElevation(geometry).then((result) => {
                    point.z = result.geometry.z;
                    elevationChanged = true;
                }),
                findReferenceId(geometry).then((ref) => {
                    point.ref ||= ref;
                })
            ]).catch((error) => {
                console.error("Could not look up waypoint elevation or reference:", error);
            }).finally(() => {
                if (session.points.includes(point)) {
                    // A slow lookup can finish after the draft line was built; keep the line's elevation in sync.
                    if (elevationChanged && session.reshape && !session.reshape.syncing) {
                        applyPointsToReshapeGraphic();
                    }
                    refreshWaypoints();
                }
            });
            return point;
        }

        function samePosition(point, [x, y]) {
            return Math.abs(point.x - x) < 1e-6 && Math.abs(point.y - y) < 1e-6;
        }

        function positionKey({ x, y }) {
            return `${x.toFixed(3)},${y.toFixed(3)}`;
        }

        // Matches the waypoints to a sketched path in place, keeping each waypoint's reference ID and elevation.
        function alignPoints(path, { useZ, restore }) {
            const points = session.points;
            if (path.length === points.length) {
                path.forEach(([x, y, z], index) => {
                    Object.assign(points[index], { x, y }, useZ && z != null ? { z } : {});
                });
                return;
            }
            const aligned = [];
            let next = 0;
            for (const coordinates of path) {
                let match = next;
                while (match < points.length && !samePosition(points[match], coordinates)) {
                    match++;
                }
                if (match < points.length) {
                    aligned.push(points[match]);
                    next = match + 1;
                } else {
                    const [x, y] = coordinates;
                    aligned.push(restore?.get(positionKey({ x, y })) ?? createWaypoint(coordinates, { queryElevation: !useZ }));
                }
            }
            points.splice(0, points.length, ...aligned);
        }

        //#endregion

        //#region Create New Route

        const drawSketch = new SketchViewModel({
            layer: pointGraphicsLyr,
            view: mapView,
            updateOnGraphicClick: false,
            snappingOptions,
            labelOptions: { enabled: true },
            tooltipOptions: { enabled: true }
        });

        drawSketch.on("create", (event) => {
            if (session.mode !== "draw") {
                return;
            }
            const info = event.toolEventInfo;
            if (info?.type === "vertex-add") {
                const index = info.vertices?.[0]?.vertexIndex ?? session.points.length;
                session.points.length = Math.min(session.points.length, index);
                session.redo = [];
                session.points.push(...info.added.map((coordinates) => createWaypoint(coordinates, { queryElevation: true })));
                refreshWaypoints();
            } else if (event.state === "complete") {
                completeDrawing(event.graphic);
            } else if (event.state === "cancel") {
                // Esc inside the map cancels the sketch. If the user keeps the route, continue as a draft.
                cancelRouteCreation().then((discarded) => {
                    if (!discarded && session.mode === "draw") {
                        startDraft();
                    }
                });
            }
        });

        // The SketchViewModel only reports undo/redo, so mirror its vertex stack here.
        drawSketch.on("undo", () => {
            if (session.mode === "draw" && session.points.length) {
                session.redo.push(session.points.pop());
                refreshWaypoints();
            }
        });

        drawSketch.on("redo", () => {
            if (session.mode === "draw" && session.redo.length) {
                session.points.push(session.redo.pop());
                refreshWaypoints();
            }
        });

        async function startRouteCreation() {
            if (activeViewElement !== mapElement || isCreating()) {
                return;
            }
            if (!(await leaveCurrentRoute())) {
                return;
            }
            await activeViewElement.closePopup();
            Object.assign(session, {
                mode: "draw",
                points: [],
                redo: [],
                graphic: undefined,
                dirty: false,
                color: routeColors[routeList.querySelectorAll("calcite-list-item").length % routeColors.length]
            });
            drawSketch.polylineSymbol = draftSymbol(session.color);
            waypointTable.setPoints(session.points, { emptyText: "Click the map to add waypoints." });
            setProfiles(null, true);
            updateRouteUI();
            mapView.focus();
            drawSketch.create("polyline", { hasZ: true });
        }

        function finishDrawing() {
            if (session.mode !== "draw") {
                return;
            }
            if (session.points.length < 2) {
                notify("warning", "Add at least two waypoints", "Click the map to add another waypoint before finishing.");
                return;
            }
            drawSketch.complete();
        }

        function undoWaypoint() {
            if (session.mode === "draw" && drawSketch.canUndo()) {
                drawSketch.undo();
            }
        }

        async function completeDrawing(graphic) {
            pointGraphicsLyr.removeAll();
            alignPoints(graphic?.geometry?.paths?.[0] ?? [], { useZ: false });
            if (session.points.length < 2) {
                notify("warning", "Add at least two waypoints", "A route needs a start and an end. Start drawing again.");
                session.points.length = 0;
                refreshWaypoints();
                drawSketch.create("polyline", { hasZ: true });
                return;
            }
            await startDraft();
        }

        async function startDraft() {
            session.mode = "draft";
            pointGraphicsLyr.removeAll();
            updateRouteUI();
            // Give pending elevation and Ref ID lookups a moment so the draft starts complete, but don't block on slow services.
            await Promise.race([
                Promise.all(session.points.map((point) => point.ready)),
                new Promise((resolve) => setTimeout(resolve, 3000))
            ]);
            if (session.mode !== "draft") {
                return;
            }
            waypointTable.setPoints(session.points, { editable: true });
            const graphic = new Graphic({ geometry: routePolyline(session.points), symbol: draftSymbol(session.color) });
            await startReshape(mapView, graphic);
            openSaveDialog();
        }

        function autofill(input, value = "") {
            if (!input.value || input.value === input.dataset.autofill) {
                input.value = value;
                input.dataset.autofill = value;
            }
        }

        function warnInvalidWaypoints() {
            if (!waypointTable.invalidCount) {
                return false;
            }
            notify("warning", "Fix the highlighted waypoint values",
                "Cells outlined in red have invalid values. Hover over a cell to see why.");
            return true;
        }

        function openSaveDialog() {
            if (session.mode !== "draft" || warnInvalidWaypoints()) {
                return;
            }
            autofill(routeDepInput, session.points[0]?.ref);
            autofill(routeArrInput, session.points.at(-1)?.ref);
            routeColorPicker.value = session.color;
            saveDialog.open = true;
        }

        function resetSaveDialog() {
            for (const input of [routeNameInput, routeDepInput, routeArrInput]) {
                input.value = "";
                delete input.dataset.autofill;
            }
            routeNameInput.status = "idle";
        }

        function markRouteNameInvalid(message) {
            routeNameInput.validationMessage = message;
            routeNameInput.status = "invalid";
            routeNameInput.setFocus?.();
        }

        routeNameInput.addEventListener("calciteInputTextInput", () => {
            routeNameInput.status = "idle";
        });

        routeColorPicker.addEventListener("calciteColorPickerChange", () => {
            if (!routeColorPicker.value) {
                return;
            }
            session.color = routeColorPicker.value;
            if (session.mode === "draft" && session.reshape) {
                session.reshape.graphic.symbol = draftSymbol(session.color);
            }
        });

        document.getElementById("route-save-cancel").addEventListener("click", () => {
            saveDialog.open = false;
        });

        document.getElementById("route-save").addEventListener("click", async (event) => {
            const button = event.currentTarget;
            const name = routeNameInput.value.trim();
            if (button.loading || session.mode !== "draft") {
                return;
            }
            if (!name) {
                markRouteNameInvalid("Enter a route name.");
                return;
            }
            if (warnInvalidWaypoints()) {
                return;
            }

            button.loading = true;
            try {
                if (await routing.routeNameExists(name)) {
                    markRouteNameInvalid(`A route named "${name}" already exists. Choose a different name.`);
                    return;
                }
                await routing.saveNewRoute({
                    name,
                    departing: routeDepInput.value.trim(),
                    arriving: routeArrInput.value.trim(),
                    color: session.color,
                    points: session.points.map(({ x, y, z, ref }) => [x, y, z, ref])
                });
            } catch (error) {
                console.error("Could not save the new route:", error);
                notify("danger", "Could not save the route", errorMessage(error));
                return;
            } finally {
                button.loading = false;
            }

            notify("success", `Route "${name}" saved`);
            const visibleRoutes = [...routing.selectedRouteNames(), name];
            endRouteCreation();
            resetSaveDialog();
            await routing.populateExistingRoutes(visibleRoutes);
            const graphic = routing.findRouteGraphic(name);
            if (graphic && session.mode === "none") {
                showRouteDetails(graphic);
            }
        });

        // Resolves true when the new route was discarded.
        async function cancelRouteCreation({ confirm = true } = {}) {
            if (!isCreating()) {
                return true;
            }
            if (confirm && session.points.length >= 2) {
                const discard = await confirmAction({
                    heading: "Discard this route?",
                    message: `The ${session.points.length} waypoints you've added will be lost.`,
                    confirmLabel: "Discard route"
                });
                if (!discard) {
                    return false;
                }
            }
            endRouteCreation();
            return true;
        }

        function endRouteCreation() {
            Object.assign(session, { mode: "none", points: [], redo: [], dirty: false });
            drawSketch.cancel();
            endReshape();
            pointGraphicsLyr.removeAll();
            saveDialog.open = false;
            waypointTable.setPoints(session.points);
            setProfiles(null, false);
            updateRouteUI();
        }

        $("#create-route").on("click", () => {
            startRouteCreation().catch((error) => {
                console.error("Could not start drawing a route:", error);
                notify("danger", "Could not start drawing a route", errorMessage(error));
            });
        });
        $(undoButton).on("click", undoWaypoint);
        $(finishButton).on("click", finishDrawing);
        $(saveDraftButton).on("click", openSaveDialog);
        $("#cancel-vertices").on("click", () => cancelRouteCreation());

        //#endregion

        //#region Reshape Session (shared by new drafts and existing route edits)

        async function startReshape(view, graphic) {
            endReshape();
            const sketch = new SketchViewModel({
                view,
                layer: routeEditGraphicLyr,
                updateOnGraphicClick: false,
                snappingOptions,
                tooltipOptions: { enabled: true }
            });
            const reshape = { sketch, graphic, syncing: false, removed: new Map() };
            const isCurrent = () => session.reshape === reshape && !reshape.syncing;
            session.reshape = reshape;
            routeEditGraphicLyr.add(graphic);

            sketch.on("update", ({ state, toolEventInfo }) => {
                if (!isCurrent()) {
                    return;
                }
                if (state === "complete") {
                    // Clicking off the line ends the update; keep the route editable until Save or Cancel.
                    keepReshapeActive(reshape);
                } else if (["vertex-add", "vertex-remove", "reshape", "reshape-stop", "move", "move-stop"].includes(toolEventInfo?.type)) {
                    syncPointsFromReshape(reshape, toolEventInfo);
                }
            });
            sketch.on(["undo", "redo"], () => {
                if (isCurrent()) {
                    syncPointsFromReshape(reshape);
                }
            });
            // The Delete key removes the whole graphic when no vertex is selected; put it back.
            sketch.on("delete", () => {
                if (session.reshape === reshape) {
                    routeEditGraphicLyr.add(graphic);
                    keepReshapeActive(reshape);
                }
            });

            await sketch.update([graphic], routeUpdateOptions);
        }

        function keepReshapeActive(reshape) {
            setTimeout(() => {
                if (session.reshape === reshape && !reshape.sketch.updateGraphics.length) {
                    reshape.sketch.update([reshape.graphic], routeUpdateOptions).catch((error) => {
                        console.error("Could not resume route reshaping:", error);
                    });
                }
            });
        }

        function syncPointsFromReshape(reshape, info) {
            const path = reshape.graphic.geometry.paths[0];
            const vertices = info?.vertices ?? [];
            if (info?.type === "vertex-add") {
                for (const { vertexIndex } of [...vertices].sort((a, b) => a.vertexIndex - b.vertexIndex)) {
                    session.points.splice(vertexIndex, 0, createWaypoint(path[vertexIndex], { queryElevation: false }));
                }
            } else if (info?.type === "vertex-remove") {
                for (const { vertexIndex } of [...vertices].sort((a, b) => b.vertexIndex - a.vertexIndex)) {
                    const [removed] = session.points.splice(vertexIndex, 1);
                    if (removed) {
                        reshape.removed.set(positionKey(removed), removed);
                    }
                }
            }
            alignPoints(path, { useZ: true, restore: reshape.removed });
            session.dirty = true;
            refreshWaypoints();
        }

        function applyPointsToReshapeGraphic() {
            const reshape = session.reshape;
            reshape.syncing = true;
            reshape.sketch.cancel();
            reshape.graphic.geometry = routePolyline(session.points);
            reshape.syncing = false;
            keepReshapeActive(reshape);
        }

        function endReshape() {
            const reshape = session.reshape;
            if (!reshape) {
                return;
            }
            session.reshape = undefined;
            reshape.sketch.cancel();
            reshape.sketch.destroy();
            routeEditGraphicLyr.removeAll();
        }

        //#endregion

        //#region Select Existing Route

        function showRouteDetails(graphic) {
            endReshape();
            const { attributes } = graphic;
            Object.assign(session, {
                mode: "view",
                graphic,
                dirty: false,
                points: graphic.geometry.paths[0].map(([x, y, z], index) => ({
                    x, y, z: z ?? 0, ref: attributes.navReference[index] ?? ""
                }))
            });
            $("#form-route-name").val(attributes.route_name);
            $("#depart-fac").val(attributes.departing_fac);
            $("#arrive-fac").val(attributes.arriving_fac);
            $("#color-picker").val(attributes.display_color);
            $("#display-color").val(attributes.display_color);
            $("#display-color-button").text(attributes.display_color);
            waypointTable.setPoints(session.points);
            setProfiles(graphic.geometry, true);
            updateRouteUI();
        }

        function clearRouteDetails() {
            endReshape();
            Object.assign(session, { mode: "none", graphic: undefined, points: [], dirty: false });
            waypointTable.setPoints(session.points);
            setProfiles(null, false);
            updateRouteUI();
        }

        // Ends whatever route activity is in progress, asking before discarding work. Resolves false if the user stays.
        async function leaveCurrentRoute() {
            if (session.mode === "edit") {
                return cancelEdits();
            }
            if (isCreating()) {
                return cancelRouteCreation();
            }
            return true;
        }

        function bindRouteSelection(viewElement, view) {
            view.on("click", async (event) => {
                if (viewElement !== activeViewElement || (session.mode !== "none" && session.mode !== "view")) {
                    return;
                }
                try {
                    const { results } = await view.hitTest(event, { include: existingRoutesLyr });
                    const graphic = results.find((result) => result.type === "graphic")?.graphic;
                    if (graphic && (session.mode === "none" || session.mode === "view")) {
                        showRouteDetails(graphic);
                        await viewElement.openPopup({ features: [graphic] });
                    }
                } catch (error) {
                    console.error("Could not select an existing route:", error);
                }
            });
        }

        bindRouteSelection(mapElement, mapView);
        sceneReady.then((view) => bindRouteSelection(sceneElement, view), () => {
            // Scene startup reports its own error.
        });

        routeList.addEventListener("calciteListItemSelect", async (event) => {
            const item = event.target;
            const routeName = item.label;
            if (!item.selected && session.graphic?.attributes.route_name === routeName) {
                if (!(await leaveCurrentRoute())) {
                    item.selected = true;
                    return;
                }
                clearRouteDetails();
                await activeViewElement.closePopup();
            }
            await routing.setRouteVisibility(routeName, item.selected);
        });

        routeList.addEventListener("click", (event) => {
            const action = event.target.closest?.("calcite-action[data-route-action]");
            if (!action) {
                return;
            }
            event.stopPropagation();
            handleRouteListAction(action.closest("calcite-list-item"), action.dataset.routeAction).catch((error) => {
                console.error("Route action failed:", error);
                notify("danger", "Something went wrong", errorMessage(error));
            });
        });

        async function handleRouteListAction(item, action) {
            const routeName = item.label;
            if (action === "delete") {
                await deleteRouteWithConfirmation(routeName);
                return;
            }

            item.selected = true;
            await routing.setRouteVisibility(routeName, true);
            const graphic = routing.findRouteGraphic(routeName);
            if (!graphic) {
                return;
            }

            if (action === "edit") {
                await startEditing(graphic);
            } else if (action === "zoom") {
                if (session.graphic !== graphic) {
                    if (!(await leaveCurrentRoute())) {
                        return;
                    }
                    await activeViewElement.closePopup();
                    showRouteDetails(graphic);
                }
                await activeView.goTo(graphic.geometry.extent.clone().expand(1.5));
            }
        }

        //#endregion

        //#region Edit Existing Route

        async function startEditing(graphic) {
            if (session.mode === "edit" && session.graphic === graphic) {
                return;
            }
            if (!(await leaveCurrentRoute())) {
                return;
            }
            await activeViewElement.closePopup();
            showRouteDetails(graphic);
            session.mode = "edit";
            waypointTable.setPoints(session.points, { editable: true });
            updateRouteUI();

            const editableGraphic = graphic.clone();
            editableGraphic.geometry = routePolyline(session.points);
            editableGraphic.symbol = {
                type: "simple-line",
                color: "cyan",
                style: "dash",
                width: "4px"
            };
            await startReshape(activeView, editableGraphic);
        }

        // Resolves true when the edits were discarded.
        async function cancelEdits({ confirm = true } = {}) {
            if (session.mode !== "edit") {
                return true;
            }
            if (confirm && session.dirty) {
                const discard = await confirmAction({
                    heading: "Discard your changes?",
                    message: `Unsaved changes to "${session.graphic.attributes.route_name}" will be lost.`,
                    confirmLabel: "Discard changes"
                });
                if (!discard) {
                    return false;
                }
            }
            showRouteDetails(session.graphic);
            return true;
        }

        function bindRouteActions(viewElement) {
            const popup = viewElement.popupElement;
            popup.addEventListener("arcgisTriggerAction", ({ detail }) => {
                const graphic = popup.selectedFeature;
                if (!graphic || viewElement !== activeViewElement) {
                    return;
                }
                if (detail.action.id === "edit-attributes") {
                    startEditing(graphic).catch((error) => {
                        clearRouteDetails();
                        console.error("Could not start editing the route:", error);
                        notify("danger", "Could not start editing the route", errorMessage(error));
                    });
                } else if (detail.action.id === "delete-route") {
                    deleteRouteWithConfirmation(graphic.attributes.route_name);
                }
            });
        }

        bindRouteActions(mapElement);
        sceneReady.then(() => bindRouteActions(sceneElement), () => {
            // Scene startup reports its own error.
        });

        $("#cancel-edits").on("click", () => cancelEdits());

        for (const input of [document.getElementById("depart-fac"), document.getElementById("arrive-fac")]) {
            input.addEventListener("calciteInputTextInput", () => {
                if (session.mode === "edit") {
                    session.dirty = true;
                }
            });
        }

        $("#save-edits").on("click", async (event) => {
            const button = event.currentTarget;
            if (button.loading || session.mode !== "edit" || warnInvalidWaypoints()) {
                return;
            }
            const routeName = session.graphic.attributes.route_name;

            button.loading = true;
            try {
                await routing.saveRouteEdits({
                    name: routeName,
                    departing: $("#depart-fac")[0].value,
                    arriving: $("#arrive-fac")[0].value,
                    color: $("#display-color")[0].value,
                    points: session.points.map(({ x, y, z, ref }) => [...toLngLat(x, y), z, ref])
                });
            } catch (error) {
                console.error("Could not save the route edits:", error);
                notify("danger", `Could not save changes to "${routeName}"`, errorMessage(error));
                return;
            } finally {
                button.loading = false;
            }

            notify("success", `Saved changes to "${routeName}"`);
            endReshape();
            session.mode = "view";
            session.dirty = false;
            waypointTable.setPoints(session.points);
            updateRouteUI();

            await routing.populateExistingRoutes();
            const graphic = routing.findRouteGraphic(routeName);
            if (session.mode === "view" && session.graphic?.attributes.route_name === routeName) {
                if (graphic) {
                    showRouteDetails(graphic);
                } else {
                    clearRouteDetails();
                }
            }
        });

        $("#display-color-button").on("click", () => {
            $("#color-picker-panel").css("display", "grid");
            $("#confirm-color-edit").css("display", "block");
        });

        $("#confirm-color-edit").on("click", () => {
            const color = $("#color-picker")[0].value;
            $("#display-color-button").text(color);
            $("#display-color").val(color);
            $("#color-picker-panel").css("display", "none");
            $("#confirm-color-edit").css("display", "none");
            if (session.mode === "edit") {
                session.dirty = true;
            }
        });

        //#endregion

        //#region Delete Route

        async function deleteRouteWithConfirmation(routeName) {
            const confirmed = await confirmAction({
                heading: "Delete route?",
                message: `"${routeName}" and all of its waypoints will be permanently deleted. This can't be undone.`,
                confirmLabel: "Delete route"
            });
            if (!confirmed) {
                return;
            }
            try {
                await routing.deleteRoute(routeName);
            } catch (error) {
                console.error(`Could not delete route "${routeName}":`, error);
                notify("danger", `Could not delete "${routeName}"`, errorMessage(error));
                return;
            }

            if (session.graphic?.attributes.route_name === routeName) {
                clearRouteDetails();
            }
            await activeViewElement.closePopup();
            notify("success", `Route "${routeName}" deleted`);
            await routing.populateExistingRoutes(routing.selectedRouteNames().filter((name) => name !== routeName));
        }

        //#endregion

        //#region Keyboard Shortcuts

        const keyboardIgnoredTargets = "input, textarea, [contenteditable='true'], calcite-input-text, calcite-input, calcite-dialog, calcite-dropdown, calcite-popover, calcite-combobox, calcite-color-picker";

        document.addEventListener("keydown", (event) => {
            const path = event.composedPath();
            if (event.defaultPrevented || path.some((element) => element instanceof Element && element.matches(keyboardIgnoredTargets))) {
                return;
            }
            const key = event.key;
            if (session.mode === "draw") {
                // Inside the map, the SketchViewModel already handles Enter, Esc, Z, and R.
                if (path.includes(activeViewElement)) {
                    return;
                }
                if (key === "Enter") {
                    finishDrawing();
                } else if (key === "Escape") {
                    cancelRouteCreation();
                } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === "z") {
                    undoWaypoint();
                } else {
                    return;
                }
            } else if (key === "Escape" && session.mode === "draft" && !saveDialog.open) {
                cancelRouteCreation();
            } else if (key === "Escape" && session.mode === "edit") {
                cancelEdits();
            } else {
                return;
            }
            event.preventDefault();
        });

        //#endregion

        //#region Left Panel Navigation

        const sidePanel = document.getElementById("panel");
        const sideShellPanel = document.getElementById("panel-start");
        const sectionActions = [...sideShellPanel.querySelectorAll("calcite-action[data-section]")];

        function closeSidePanel() {
            sectionActions.forEach((action) => (action.active = false));
            sidePanel.closed = true;
            sideShellPanel.collapsed = true;
        }

        function openSection(action) {
            for (const other of sectionActions) {
                other.active = other === action;
                document.getElementById(other.dataset.section).hidden = other !== action;
            }
            sidePanel.heading = action.text;
            sidePanel.description = action.dataset.description ?? "";
            sidePanel.closed = false;
            sideShellPanel.collapsed = false;
        }

        sidePanel.addEventListener("calcitePanelClose", closeSidePanel);

        for (const action of sectionActions) {
            action.addEventListener("click", () => {
                if (action.active && !sidePanel.closed) {
                    closeSidePanel();
                } else {
                    openSection(action);
                }
            });
        }

        //#endregion

        //#region Route Details Panel

        routeDetailsPanel.addEventListener("calcitePanelClose", async () => {
            routeDetailsPanel.closed = false;
            if (await leaveCurrentRoute()) {
                clearRouteDetails();
                await activeViewElement.closePopup();
            }
        });

        let newWindow;

        $("#right-panel-launch").on("click", () => {
            newWindow = window.open("route-panel.html", "_blank", "width=500,height=600");
            if (!newWindow) {
                notify("warning", "Pop-out blocked", "Allow pop-ups for this site to open route details in a new window.");
                return;
            }
            routePanelPoppedOut = true;
            updateRouteUI();
        });

        window.addEventListener("message", (event) => {
            if (event.source !== newWindow || event.origin !== window.location.origin) {
                return;
            }
            if (event.data === "routePanelReady") {
                updatePopupContent();
            } else if (event.data === "closePanel") {
                restoreRoutePanel();
            }
        });

        window.addEventListener("focus", () => {
            if (newWindow?.closed) {
                restoreRoutePanel();
            }
        });

        function restoreRoutePanel() {
            newWindow = undefined;
            routePanelPoppedOut = false;
            updateRouteUI();
        }

        function updatePopupContent() {
            if (newWindow && !newWindow.closed) {
                const panel = document.getElementById("panel-end");
                const copy = panel.cloneNode(true);
                copy.querySelector("#right-panel-launch")?.remove();
                copy.querySelector("#route-details-panel")?.removeAttribute("closable");
                for (const input of panel.querySelectorAll("calcite-input-text")) {
                    copy.querySelector(`#${input.id}`)?.setAttribute("value", input.value);
                }
                newWindow.postMessage({ action: "updateContent", content: copy.innerHTML }, window.location.origin);
            }
        }

        //#endregion

}

initializeApplication();
