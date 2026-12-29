/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { map, layers, graphicsLayers } from "./modules/layers.js";
import { mapElement, mapView, sceneElement, sceneReady } from "./modules/mapConfiguration.js";
import { elevationProfile, elevationProfile3D, setProfileChartVisible } from "./modules/elevationProfile.js";
import * as routing from "./modules/routing.js";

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
                            open: true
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
            nextElement.classList.add("activating-view");
            nextElement.classList.remove("inactive-view");
            try {
                const is3D = nextElement === sceneElement;
                const nextView = is3D ? await sceneReady : mapView;
                await useMeasurement();
                await activeViewElement.closePopup();
                deactivateSketch();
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
                document.getElementById("create-route").hidden = is3D;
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

        let multipointVertices = [],
            userLineColor,
            routePoints = [];

        //#region Select Routes for Visibility

        document.getElementById("existing-routes").addEventListener("calciteListItemSelect", (event) => {
            routing.setRouteVisibility(event.target.label, event.target.selected);
        });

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
        $("#create-cross-section").on("click", () => {
            if (activeViewElement === sceneElement) {
                windowSketch.hidden = false;
            }
        });
        windowSketch.addEventListener("arcgisCreate", ({ detail }) => {
            if (detail.state === "complete") {
                intersectingFlights(detail.graphic.geometry).catch((error) => {
                    console.error("Could not calculate the airspace cross-section:", error);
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

        //#region Create New Route
   
        // Open Fix Creator Widget
        $("#create-fix").on("click", () => {
            $("#fix-edit-form").css("display", "contents");
            $("#fix-popover-button").css("display", "block");
            mapElement.closePopup();
        });

        // Close Fix Creator Widget
        // logic for when a fix is created or some way to reset the dropdown and hide the widget

        // Open Vertiport Creator Widget
        $("#create-vertiport").on("click", () => {
            $("#vertiport-edit-form").css("display", "contents");
            $("#vertiport-popover-button").css("display", "block");
            mapElement.closePopup();
        });

        // Close Vertiport Creator Widget
        // logic for when a fix is created or some way to reset the dropdown and hide the widget

        // Open Route Creator Toolbar and Color Picker
        $("#create-route").on("click", () => {
            $("#route-toolbar").css("display", "block");
            $("#color-picker-panel").css("display", "grid");
            $("#confirm-color").css("display", "block");
            multipointVertices = [];
            elevationProfile.geometry = null;
            setProfileChartVisible(elevationProfile, true);
            $("#waypoint-list").css("display", "none");
            mapElement.closePopup();
        });

        // Confirm the selected line color
        $("#confirm-color").on("click", () => {
            $("#add-route-vertices")[0].disabled = false;
            userLineColor = $("#color-picker")[0].value;
            $("#color-picker-panel").css("display", "none"); 
            $("#confirm-color").css("display", "none");
        });

        const pointSketchViewModel = new SketchViewModel({
            layer: pointGraphicsLyr,
            view: mapView,
            pointSymbol: {
                type: "simple-marker",
                style: "circle",
                color: "blue",
                size: "8px"
            },
            snappingOptions: {
                enabled: true,
                featureSources: [
                    { layer: navaidsLyr, enabled: true },
                    { layer: fixesLyr, enabled: true },
                    { layer: airportsLyr, enabled: true },
                    { layer: vertiportsLyr, enabled: true },
                    { layer: uamFixLyr, enabled: true }
                ]
            },
            labelOptions: { enabled: true },
            tooltipOptions: { enabled: true }
        });

        // Start adding route vertices
        $("#add-route-vertices").on("click", () => {
            mapView.focus();
            pointSketchViewModel.create("multipoint", { hasZ: true });
            $("#add-route-vertices")[0].disabled = true;
        });

        function addRouteWaypoint(point) {
            routePoints.push(point);
            routing.nextTableRow(point);
            if (routePoints.length >= 2) {
                routing.drawPrelimPath(routePoints.map((waypoint) => waypoint.slice(0, 3)), userLineColor);
                document.getElementById("complete-route").disabled = false;
            }
        }

        // After add vertices is clicked, the sketch view model becomes active and starts creating a multipoint collection
        pointSketchViewModel.on("create", (e) => {
            console.log(e);
            if (e.state == "complete") {
                console.log("complete feature");
            } else if (e.state == "start") {
                $("#waypoint-table tbody tr").remove();
                
                let graphic = new Point({
                    x: e.toolEventInfo.vertices[0].coordinates[0],
                    y: e.toolEventInfo.vertices[0].coordinates[1],
                    spatialReference: mapView.spatialReference
                });

                map.ground.queryElevation(graphic)
                    .then((elevation) => {
                        let query = {
                            geometry: graphic,
                            distance: 50,
                            units: "feet",
                            spatialRelationship: "intersects",
                            outFields: ["*"],
                            returnGeometry: false
                        };

                        let promises = [
                            fixesLyr.queryFeatures(query),
                            navaidsLyr.queryFeatures(query),
                            airportsLyr.queryFeatures(query),
                            vertiportsLyr.queryFeatures(query)
                        ];

                        Promise.all(promises)
                            .then((results) => {
                                let fixResults = results[0];
                                let navResults = results[1];
                                let aptResults = results[2];
                                let vrtResults = results[3];

                                let vert_id = "";

                                if (fixResults.features.length > 0) {
                                    vert_id = fixResults.features[0].attributes.FIX_ID;
                                } else if (navResults.features.length > 0) {
                                    vert_id = navResults.features[0].attributes.NAV_ID;
                                } else if (aptResults.features.length > 0) {
                                    vert_id = aptResults.features[0].attributes.ARPT_ID;
                                } else if (vrtResults.features.length > 0) {
                                    vert_id = vrtResults.features[0].attributes.Name;
                                }

                                let point = [e.toolEventInfo.added[0][0], e.toolEventInfo.added[0][1], elevation.geometry.z, vert_id];

                                addRouteWaypoint(point);
                            }).catch((error)  => {
                                console.error("Error querying layers:", error);
                            });
                    }).catch((error) => {
                        console.error("Error querying elevation:", error);
                    });

                $("#waypoint-list").css("display", "block");
            } else if (e.state == "active") {
                if (e.toolEventInfo.type == "vertex-add") {

                    let graphic = new Point({
                        x: e.toolEventInfo.vertices[0].coordinates[0],
                        y: e.toolEventInfo.vertices[0].coordinates[1],
                        spatialReference: mapView.spatialReference
                    });

                    map.ground.queryElevation(graphic)
                        .then((elevation) => {
                            let query = {
                                geometry: graphic,
                                distance: 50,
                                units: "feet",
                                spatialRelationship: "intersects",
                                outFields: ["*"],
                                returnGeometry: false
                            };

                            let promises = [
                                fixesLyr.queryFeatures(query),
                                navaidsLyr.queryFeatures(query),
                                airportsLyr.queryFeatures(query),
                                uamFixLyr.queryFeatures(query)
                            ];
    
                            Promise.all(promises)
                                .then((results) => {
                                    let fixResults = results[0];
                                    let navResults = results[1];
                                    let aptResults = results[2];
                                    let uamFixResults = results[3];
    
                                    let vert_id = "";
    
                                    if (fixResults.features.length > 0) {
                                        vert_id = fixResults.features[0].attributes.FIX_ID;
                                    } else if (navResults.features.length > 0) {
                                        vert_id = navResults.features[0].attributes.NAV_ID;
                                    } else if (aptResults.features.length > 0) {
                                        vert_id = aptResults.features[0].attributes.ARPT_ID;
                                    } else if (uamFixResults.features.length > 0) {
                                        vert_id = uamFixResults.features[0].attributes.fix_id;
                                    }
    
                                    let point = [e.toolEventInfo.added[0][0], e.toolEventInfo.added[0][1], elevation.geometry.z, vert_id];
    
                                    addRouteWaypoint(point);
                                }).catch((error)  => {
                                    console.error("Error querying layers:", error);
                                });
                        }).catch((error) => {
                            console.error("Error querying elevation:", error);
                        });

                }
            }
        });

        $("#waypoint-table").on("input", (e) => {
            if (e.target.cellIndex == 3) {
                // Check if z-values are non-negative numbers
                // true = green & false = red
                if (!isNaN(e.target.innerHTML) && parseFloat(e.target.innerHTML) >= 0) {
                    e.target.bgColor = "#C6EFCE";
                } else {
                    e.target.bgColor = "#FFC7CE";
                }
            } else if (e.target.cellIndex == 2) {
                // Check if y-values are numbers between -90 and 90
                // true = green & false = red
                if (!isNaN(e.target.innerHTML) && (parseFloat(e.target.innerHTML) >= -90 && parseFloat(e.target.innerHTML) <= 90)) {
                    e.target.bgColor = "#C6EFCE";
                } else {
                    e.target.bgColor = "#FFC7CE";
                }
            } else if (e.target.cellIndex == 1) {
                // Check if x-values are numbers between -180 and 180
                // true = green & false = red
                if (!isNaN(e.target.innerHTML) && (parseFloat(e.target.innerHTML) >= -180 && parseFloat(e.target.innerHTML) <= 180)) {
                    e.target.bgColor = "#C6EFCE";
                } else {
                    e.target.bgColor = "#FFC7CE";
                }
            }

            let table = document.getElementById("waypoint-table"),
                rows = table.getElementsByTagName("tr"),
                newPoints = [],
                newVertices = [],
                i, j, cells;
            
            for (i=0, j=rows.length; i<j; ++i) {
                cells = rows[i].getElementsByTagName("td");
                if (!cells.length) {
                    continue;
                }

                let long = cells[1].innerHTML,
                    lat = cells[2].innerHTML,
                    alt = cells[3].innerHTML,
                    nav = cells[4].innerHTML;

                let point = new Point({
                    latitude: lat,
                    longitude: long,
                    z: alt/3.281,
                    spatialReference: 3857
                });

                let coord = [point.x, point.y, point.z];
                let routePoint = [point.x, point.y, point.z, nav];

                newVertices.push(coord);
                newPoints.push(routePoint);
            }

            routePoints = newPoints;
            multipointVertices = newVertices;

            console.log(routePoints, multipointVertices);

            let polyline = new Polyline({
                hasZ: true,
                spatialReference: mapView.spatialReference,
                paths: multipointVertices
            });

            const graphic = new Graphic({
                geometry: polyline,
                symbol: {
                    type: "simple-line",
                    color: userLineColor,
                    width: "3",
                    style: "short-dash"
                }
            });

            drawPath(multipointVertices);

            elevationProfile.geometry = graphic.geometry;
        });

        function drawPath (vertices) {
            mapView.graphics.removeAll();

            let polyline = new Polyline({
                hasZ: true,
                spatialReference: mapView.spatialReference,
                paths: vertices
            });

            const graphic = new Graphic({
                geometry: polyline,
                symbol: {
                    type: "simple-line",
                    color: userLineColor,
                    width: "3",
                    style: "short-dash"
                }
            });

            mapView.graphics.add(graphic);
            elevationProfile.geometry = graphic.geometry;
        }

        $("#complete-route").on("click", (e) => {
            e.currentTarget.disabled = true;
            pointSketchViewModel.complete();
            $("#save")[0].disabled = false;
            $("#edit-vertices")[0].disabled = true;
        });

        // Open Save Route modal to enter attributes and push route to layer
        $("#save").on("click", () => {
            $("#route-save-modal")[0].open = true;
        });

        $("#route-save").on("click", async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
                await routing.saveNewRoute(routePoints, userLineColor);
                pointSketchViewModel.cancel();
                routePoints = [];
                multipointVertices = [];
            } catch (error) {
                console.error("Could not save the new route:", error);
            } finally {
                button.disabled = false;
            }
        });

        $("#cancel-vertices").on("click", () => {
            cancelRouteCreation();
        });

        function cancelRouteCreation () {
            pointSketchViewModel.cancel();
            multipointVertices = [];
            routePoints = [];

            $("#waypoint-table tbody tr").remove(); // remove table rows
            $("#waypoint-list").css("display", "none"); // hide table

            // Reset route creation toolbar buttons and hide
            $("#route-toolbar").css("display", "none");
            $("#color-picker-panel").css("display", "none");
            $("#save")[0].disabled = true;
            $("#complete-route")[0].disabled = true;
            $("#edit-vertices")[0].disabled = true;

            mapView.graphics.removeAll(); // remove incomplete route
            elevationProfile.geometry = null;
            setProfileChartVisible(elevationProfile, false);
        }

        //#endregion

        //#region Select Existing Route

        function bindRouteSelection(viewElement, view) {
            view.on("click", async (event) => {
                try {
                    const { results } = await view.hitTest(event, { include: existingRoutesLyr });
                    const graphic = results.find((result) => result.type === "graphic")?.graphic;
                    if (graphic && viewElement === activeViewElement) {
                        deactivateSketch();
                        selectExistingRoute(graphic);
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

        function selectExistingRoute(graphic) {
            selectedFeatureForm(graphic.attributes);
            selectedFeatureTable(graphic.geometry.paths[0], graphic.attributes.navReference);
            for (const profile of [elevationProfile, elevationProfile3D]) {
                profile.geometry = graphic.geometry;
                setProfileChartVisible(profile, true);
            }

            $("#right-panel-heading").css("display", "none");
            $("#edit-form").css("display", "flex");
            $("#waypoint-list").css("display", "block");

            updatePopupContent();
        }

        function selectedFeatureForm(attributes) {
            $("#form-route-name").val(attributes.route_name);
            $("#depart-fac").val(attributes.departing_fac);
            $("#arrive-fac").val(attributes.arriving_fac);
            $("#color-picker").val(attributes.display_color);
            $("#display-color").val(attributes.display_color);
            $("#display-color-button").text(attributes.display_color);
        }

        function selectedFeatureTable (vertices, navReference) {
            $("#waypoint-table tbody tr").remove();

            for (let i=0; i<vertices.length; i++) {
                let v = vertices[i];
                let n = navReference[i];

                let point = new Point({
                    hasZ: true,
                    spatialReference: { wkid: 3857 },
                    x: v[0],
                    y: v[1],
                    z: v[2]
                });

                let nextRow = $("#waypoint-table tbody")[0].insertRow(-1);
                let nextVert = nextRow.insertCell(0);
                let nextX = nextRow.insertCell(1);
                let nextY = nextRow.insertCell(2);
                let nextZ = nextRow.insertCell(3);
                let nextNav = nextRow.insertCell(4);
        
                nextVert.innerHTML = nextRow.rowIndex
                nextX.innerHTML = point.longitude.toFixed(6);
                nextX.setAttribute("contentEditable", "true");
                nextY.innerHTML = point.latitude.toFixed(6);
                nextY.setAttribute("contentEditable", "true");
                nextZ.innerHTML = (v[2] * 3.281).toFixed(0);
                nextZ.setAttribute("contentEditable", "true");
                nextNav.innerHTML = n;
                nextNav.setAttribute("contentEditable", "true");
            }
        }

        function updateSelectedFeatureTable (vertices, navReference, eventType) {
            $("#waypoint-table tbody tr").remove();

            if (eventType === "vertex-add") {
                for (let i=0; i<vertices.length; i++) {
                    let v = vertices[i];
                    let n = navReference[i];
    
                    let point = new Point({
                        hasZ: true,
                        spatialReference: { wkid: 3857 },
                        x: v[0],
                        y: v[1],
                        z: v[2]
                    });
    
                    let nextRow = $("#waypoint-table tbody")[0].insertRow(-1);
                    let nextVert = nextRow.insertCell(0);
                    let nextX = nextRow.insertCell(1);
                    let nextY = nextRow.insertCell(2);
                    let nextZ = nextRow.insertCell(3);
                    let nextNav = nextRow.insertCell(4);
            
                    nextVert.innerHTML = nextRow.rowIndex
                    nextX.innerHTML = point.longitude.toFixed(6);
                    nextX.setAttribute("contentEditable", "true");
                    nextY.innerHTML = point.latitude.toFixed(6);
                    nextY.setAttribute("contentEditable", "true");
                    nextZ.innerHTML = (v[2] * 3.281).toFixed(0);
                    nextZ.setAttribute("contentEditable", "true");
                    nextNav.innerHTML = n;
                    nextNav.setAttribute("contentEditable", "true");
                }
            } else {
                for (let i=0; i<vertices.length; i++) {
                    let v = vertices[i];
                    let n = navReference[i];
    
                    let point = new Point({
                        hasZ: true,
                        spatialReference: { wkid: 3857 },
                        x: v[0],
                        y: v[1],
                        z: v[2]
                    });
    
                    let nextRow = $("#waypoint-table tbody")[0].insertRow(-1);
                    let nextVert = nextRow.insertCell(0);
                    let nextX = nextRow.insertCell(1);
                    let nextY = nextRow.insertCell(2);
                    let nextZ = nextRow.insertCell(3);
                    let nextNav = nextRow.insertCell(4);
            
                    nextVert.innerHTML = nextRow.rowIndex
                    nextX.innerHTML = point.longitude.toFixed(6);
                    nextX.setAttribute("contentEditable", "true");
                    nextY.innerHTML = point.latitude.toFixed(6);
                    nextY.setAttribute("contentEditable", "true");
                    nextZ.innerHTML = (v[2] * 3.281).toFixed(0);
                    nextZ.setAttribute("contentEditable", "true");
                    nextNav.innerHTML = n;
                    nextNav.setAttribute("contentEditable", "true");
                }
            }
        }

        //#endregion

        //#region Edit Existing Route

        function bindRouteActions(viewElement) {
            const popup = viewElement.popupElement;
            popup.addEventListener("arcgisTriggerAction", ({ detail }) => {
                const graphic = popup.selectedFeature;
                if (!graphic || viewElement !== activeViewElement) {
                    return;
                }
                if (detail.action.id === "edit-attributes") {
                    editRouteAttributes(graphic).catch((error) => {
                        deactivateSketch();
                        console.error("Could not start editing the route:", error);
                    });
                } else if (detail.action.id === "delete-route" && viewElement === mapElement) {
                    routing.deleteRoute(graphic.attributes.route_name);
                }
            });
        }

        bindRouteActions(mapElement);
        sceneReady.then(() => bindRouteActions(sceneElement), () => {
            // Scene startup reports its own error.
        });

        $("#cancel-edits").on("click", deactivateSketch);

        $("#save-edits").on("click", async (event) => {
            let table = document.getElementById("waypoint-table"),
                rows = table.getElementsByTagName("tr"),
                newVertices = [],
                i, j, cells;

            for (i=1, j=rows.length; i<j; ++i) {
                cells = rows[i].getElementsByTagName("td");

                let long = cells[1].innerHTML,
                    lat = cells[2].innerHTML,
                    alt = cells[3].innerHTML,
                    nav = cells[4].innerHTML;
                
                let point = new Point({
                    latitude: lat,
                    longitude: long,
                    z: alt/3.281,
                    spatialReference: 4326
                });
    
                let coord = [point.x, point.y, point.z, nav];
    
                newVertices.push(coord);
            }

            const button = event.currentTarget;
            button.disabled = true;
            try {
                await routing.saveRouteEdits(newVertices);
                deactivateSketch();
            } catch (error) {
                console.error("Could not save the route edits:", error);
            } finally {
                button.disabled = false;
            }
        });

        let routeEditSketch;
        const routeUpdateOptions = {
            tool: "reshape",
            enableZ: true,
            enableScaling: false,
            enableRotation: false,
            toggleToolOnClick: false,
            reshapeOptions: { shapeOperation: "none" }
        };

        function createRouteEditSketch(view, navReference) {
            const sketch = new SketchViewModel({
                view,
                layer: routeEditGraphicLyr,
                creationMode: "update",
                updateOnGraphicClick: false
            });
            sketch.on("update", ({ state, graphics, toolEventInfo }) => {
                if (state === "active" || state === "complete") {
                    const geometry = graphics[0].geometry;
                    elevationProfile.geometry = geometry;
                    elevationProfile3D.geometry = geometry;
                    if (state === "active" && toolEventInfo) {
                        updateSelectedFeatureTable(geometry.paths[0], navReference, toolEventInfo.type);
                    } else if (state === "complete") {
                        selectedFeatureTable(geometry.paths[0], navReference);
                    }
                }
            });
            return sketch;
        }

        function deactivateSketch() {
            if (!routeEditSketch) {
                return;
            }
            routeEditSketch.cancel();
            routeEditSketch.destroy();
            routeEditSketch = undefined;
            routeEditGraphicLyr.removeAll();
            $("#button-row").hide();
            $("#display-color-button")[0].disabled = true;
            $("#depart-fac")[0].readOnly = true;
            $("#arrive-fac")[0].readOnly = true;
        }

        $("#display-color-button").on("click", () => {
            $("#color-picker-panel").css("display", "grid");
            $("#confirm-color-edit").css("display", "block");
        });

        $("#confirm-color-edit").on("click", () => {
            console.log($("#color-picker")[0].value)
            $("#display-color-button").text($("#color-picker")[0].value);
            $("#display-color").val($("#color-picker")[0].value);
            $("#color-picker-panel").css("display", "none");
            $("#confirm-color-edit").css("display", "none");
        });

        async function editRouteAttributes(graphic) {
            await activeViewElement.closePopup();
            deactivateSketch();
            selectExistingRoute(graphic);
            $("#button-row").css("display", "flex");
            $("#display-color-button")[0].disabled = false;
            $("#depart-fac")[0].readOnly = false;
            $("#arrive-fac")[0].readOnly = false;

            let editableGraphic = graphic.clone();

            editableGraphic.symbol = {
                type: "simple-line",
                color: "cyan",
                style: "dash",
                width: "4px"
            };

            routeEditGraphicLyr.add(editableGraphic);
            
            routeEditSketch = createRouteEditSketch(activeView, [...graphic.attributes.navReference]);
            await routeEditSketch.update([editableGraphic], routeUpdateOptions);
        }

        //#endregion

        const panel = $("#panel")[0];
        const shellPanel = $("#panel-start")[0];
        const actions = shellPanel?.querySelectorAll("calcite-action");

        panel?.addEventListener("calcitePanelClose", (event) => {
            actions?.forEach(action => (action.active = false));
            shellPanel.collapsed = true;
        });

        actions?.forEach(el => {
            if (el.text != "Create Route" && el.text != "Create Vertiport" && el.text != "Create Fix" && el.text != "Airspace Cross-Section") {
                console.log(el);
                el.addEventListener("click", (event) => {
                    actions?.forEach(action => (action.active = false));
                    if (shellPanel.collapsed == true) {
                        el.active = panel.closed;
                        shellPanel.collapsed = !shellPanel.collapsed;
                        panel.closed = !panel.closed;
                    } else if (panel.heading == event.target.text && shellPanel.collapsed == false) {
                        el.active = panel.closed;
                        shellPanel.collapsed = !shellPanel.collapsed;
                        panel.closed = !panel.closed;
                    }

                    panel.heading = event.target.text;

                    if (event.target.text == "Map Contents") {
                        $('#map-content').css('display', 'block');
                        $('#routes-container').css('display', 'none');
                        $('#vertiports-container').css('display', 'none');
                        $('#aam-fixes-container').css('display', 'none');
                        $('#analysis-tools-container').css('display', 'none');
                    } else if (event.target.text == "Routes") {
                        $('#map-content').css('display', 'none');
                        $('#routes-container').css('display', 'block');
                        $('#vertiports-container').css('display', 'none');
                        $('#aam-fixes-container').css('display', 'none');
                        $('#analysis-tools-container').css('display', 'none');
                    } else if (event.target.text == "Vertiports") {
                        $('#map-content').css('display', 'none');
                        $('#routes-container').css('display', 'none');
                        $('#vertiports-container').css('display', 'block');
                        $('#aam-fixes-container').css('display', 'none');
                        $('#analysis-tools-container').css('display', 'none');
                    } else if (event.target.text == "AAM Fixes") {
                        $('#map-content').css('display', 'none');
                        $('#routes-container').css('display', 'none');
                        $('#vertiports-container').css('display', 'none');
                        $('#aam-fixes-container').css('display', 'block');
                        $('#analysis-tools-container').css('display', 'none');
                    } else if (event.target.text == "Analysis Tools") {
                        $('#map-content').css('display', 'none');
                        $('#routes-container').css('display', 'none');
                        $('#vertiports-container').css('display', 'none');
                        $('#aam-fixes-container').css('display', 'none');
                        $('#analysis-tools-container').css('display', 'block');
                    }
                });
            }
        });

        let newWindow;

        $("#right-panel-launch").on("click", () => {
            newWindow = window.open("route-panel.html", "_blank", "width=500,height=600");
            if (!newWindow) {
                console.error("The browser blocked the route details window.");
                return;
            }
            $("#panel-end").hide();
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
            $("#panel-end").show();
            newWindow = undefined;
        }

        function updatePopupContent() {
            if (newWindow && !newWindow.closed) {
                const panel = document.getElementById("panel-end");
                const copy = panel.cloneNode(true);
                copy.querySelector("#right-panel-launch").remove();
                for (const input of panel.querySelectorAll("calcite-input-text")) {
                    copy.querySelector(`#${input.id}`).setAttribute("value", input.value);
                }
                newWindow.postMessage({ action: "updateContent", content: copy.innerHTML }, window.location.origin);
            }
        }

}

initializeApplication();
