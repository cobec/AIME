/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { mapView } from "./mapConfiguration.js";
import { layers, graphicsLayers } from "./layers.js";
import { notify, errorMessage } from "./notifications.js";

const [Point, Polyline, Graphic, lengthOperator, bufferOperator] = await $arcgis.import([
    "@arcgis/core/geometry/Point.js",
    "@arcgis/core/geometry/Polyline.js",
    "@arcgis/core/Graphic.js",
    "@arcgis/core/geometry/operators/geodeticLengthOperator.js",
    "@arcgis/core/geometry/operators/bufferOperator.js"
]);

await lengthOperator.geodeticLengthLoad();

const { uamLyr, existingRoutesLyr } = layers;
const { routeBufferLyr } = graphicsLayers;
const pendingRoutes = new Map();

function routeLength(polyline) {
    return lengthOperator.geodeticLengthExecute(polyline, { unit: "nautical-miles" }).toFixed(2);
}

function routeNameWhere(routeName) {
    return `route_name = '${routeName.replaceAll("'", "''")}'`;
}

function throwFirstEditError(results) {
    const failed = results.find((result) => result.error);
    if (failed) {
        throw failed.error;
    }
}

async function routeNameExists(routeName) {
    const name = routeName.replaceAll("'", "''").toUpperCase();
    const count = await uamLyr.queryFeatureCount({ where: `UPPER(route_name) = '${name}'` });
    return count > 0;
}

// points: [x, y, z, navId] in the map's Web Mercator coordinates, z in meters.
async function saveNewRoute({ name, departing, arriving, color, points }) {
    if (!name || points.length < 2) {
        throw new Error("A route requires a name and at least two waypoints.");
    }

    const polyline = new Polyline({
        paths: [points.map(([x, y, z]) => [x, y, z])],
        hasZ: true,
        spatialReference: mapView.spatialReference
    });
    const distance = routeLength(polyline);

    const addFeatures = points.map((p, index) => {
        const point_seq = (index + 1) * 10;
        return new Graphic({
            geometry: new Point({
                x: p[0],
                y: p[1],
                z: p[2],
                spatialReference: { wkid: 3857 }
            }),
            attributes: {
                "route_name": name,
                "departing_fac": departing,
                "arriving_fac": arriving,
                "display_color": color,
                "latitude": p[1],
                "longitude": p[0],
                "altitude": p[2],
                "nav_id": p[3],
                "distance": distance,
                "point_seq": point_seq,
                "unique_id": name + "_" + point_seq
            }
        });
    });

    const result = await uamLyr.applyEdits({ addFeatures });
    throwFirstEditError(result.addFeatureResults);
}

// points: [longitude, latitude, z, navId], z in meters. Existing point features are reused in
// sequence order, extra waypoints are added, and leftover point features are deleted.
async function saveRouteEdits({ name, departing, arriving, color, points }) {
    if (points.length < 2) {
        throw new Error("A route requires at least two waypoints.");
    }

    const { features } = await uamLyr.queryFeatures({
        where: routeNameWhere(name),
        outFields: ["*"],
        orderByFields: ["point_seq ASC"]
    });

    const polyline = new Polyline({
        paths: [points.map(([x, y, z]) => [x, y, z])],
        hasZ: true,
        spatialReference: { wkid: 4326 }
    });
    const distance = routeLength(polyline);

    const addFeatures = [];
    const updateFeatures = [];
    points.forEach((p, index) => {
        const point_seq = (index + 1) * 10;
        const attributes = {
            "route_name": name,
            "departing_fac": departing,
            "arriving_fac": arriving,
            "display_color": color,
            "latitude": p[1],
            "longitude": p[0],
            "altitude": p[2] * 3.281,
            "nav_id": p[3],
            "distance": distance,
            "point_seq": point_seq,
            "unique_id": name + "_" + point_seq
        };
        const existing = features[index];
        if (existing) {
            attributes.OBJECTID = existing.attributes.OBJECTID;
        }
        const graphic = new Graphic({
            geometry: new Point({ x: p[0], y: p[1], z: p[2], spatialReference: { wkid: 4326 } }),
            attributes
        });
        (existing ? updateFeatures : addFeatures).push(graphic);
    });
    const deleteFeatures = features.slice(points.length).map((feature) => ({ objectId: feature.attributes.OBJECTID }));

    const result = await uamLyr.applyEdits({ addFeatures, updateFeatures, deleteFeatures });
    throwFirstEditError([...result.addFeatureResults, ...result.updateFeatureResults, ...result.deleteFeatureResults]);
}

async function deleteRoute(routeName) {
    const { features } = await uamLyr.queryFeatures({
        where: routeNameWhere(routeName),
        outFields: ["OBJECTID"]
    });
    const result = await uamLyr.applyEdits({
        deleteFeatures: features.map((feature) => ({ objectId: feature.attributes.OBJECTID }))
    });
    throwFirstEditError(result.deleteFeatureResults);
}

function selectedRouteNames() {
    return document.getElementById("existing-routes").selectedItems.map((item) => item.label);
}

function createRouteAction(action, icon, text) {
    const element = document.createElement("calcite-action");
    element.slot = "actions-end";
    element.icon = icon;
    element.text = text;
    element.scale = "s";
    element.dataset.routeAction = action;
    return element;
}

// Rebuilds the route list and redraws the routes in selectedItems. Resolves once they are displayed.
async function populateExistingRoutes(selectedItems = selectedRouteNames()) {
    pendingRoutes.clear();
    existingRoutesLyr.removeAll();
    routeBufferLyr.removeAll();

    const list = document.getElementById("existing-routes");
    list.loading = true;
    try {
        const results = await uamLyr.queryFeatures({
            where: "1=1",
            outFields: ["route_name", "distance", "point_seq"],
            orderByFields: ["route_name ASC", "point_seq ASC"],
            returnGeometry: false
        });
        const uniqueRoutes = new Set();
        const items = [];
        for (const feature of results.features) {
            const routeName = feature.attributes.route_name;
            if (uniqueRoutes.has(routeName)) {
                continue;
            }
            uniqueRoutes.add(routeName);
            const item = document.createElement("calcite-list-item");
            item.label = routeName;
            item.value = routeName;
            item.description = `Distance: ${feature.attributes.distance} nautical miles`;
            item.selected = selectedItems.includes(routeName);
            item.append(
                createRouteAction("zoom", "zoom-to-object", "Zoom to and show details"),
                createRouteAction("edit", "pencil", "Edit route"),
                createRouteAction("delete", "trash", "Delete route")
            );
            items.push(item);
        }
        list.replaceChildren(...items);
        await Promise.all(items.filter((item) => item.selected).map((item) => setRouteVisibility(item.label, true)));
    } catch (error) {
        console.error("Could not load the existing routes:", error);
        notify("danger", "Could not load routes", errorMessage(error));
    } finally {
        list.loading = false;
    }
}

function findRouteGraphic(routeName) {
    return existingRoutesLyr.graphics.find((graphic) => graphic.attributes.route_name === routeName);
}

// Resolves when the route is drawn (or removed). Concurrent requests for one route share a load.
function setRouteVisibility(routeName, selected) {
    if (!selected) {
        pendingRoutes.delete(routeName);
        for (const layer of [existingRoutesLyr, routeBufferLyr]) {
            layer.removeMany(layer.graphics.filter((graphic) => graphic.attributes.route_name === routeName).toArray());
        }
        return Promise.resolve();
    }
    if (findRouteGraphic(routeName)) {
        return Promise.resolve();
    }
    if (pendingRoutes.has(routeName)) {
        return pendingRoutes.get(routeName).request;
    }
    const token = {};
    const request = loadRoute(routeName, token).finally(() => {
        if (pendingRoutes.get(routeName)?.token === token) {
            pendingRoutes.delete(routeName);
        }
    });
    pendingRoutes.set(routeName, { token, request });
    return request;
}

async function loadRoute(routeName, token) {
    try {
        const results = await uamLyr.queryFeatures({
            where: routeNameWhere(routeName),
            returnZ: true,
            returnGeometry: true,
            outSpatialReference: mapView.spatialReference,
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        });
        if (pendingRoutes.get(routeName)?.token !== token) {
            return;
        }
        if (results.features.length < 2) {
            throw new Error("The route has fewer than two waypoints.");
        }
        const {
            route_name,
            distance,
            departing_fac: depFac,
            arriving_fac: arrFac,
            display_color: displayColor
        } = results.features[0].attributes;

        const route = new Polyline({
            hasZ: true,
            paths: [results.features.map(({ geometry }) => [geometry.x, geometry.y, geometry.z])],
            spatialReference: mapView.spatialReference
        });

        const popupText = `<table>
                                <tr>
                                    <td>Route Name</th>
                                    <td>${route_name}</td>
                                </tr>
                                <tr>
                                    <td>Departing From</th>
                                    <td>${depFac}</td>
                                </tr>
                                <tr>
                                    <td>Arriving At</th>
                                    <td>${arrFac}</td>
                                </tr>
                                <tr>
                                    <td>Flight Length</th>
                                    <td>${distance} nm</td>
                                </tr>
                            </table>`;

        const routeGraphic = new Graphic({
            geometry: route,
            attributes: {
                route_name,
                departing_fac: depFac,
                arriving_fac: arrFac,
                navReference: results.features.map((feature) => feature.attributes.nav_id),
                display_color: displayColor
            },
            popupTemplate: {
                title: route_name,
                content: popupText,
                actions: [
                    {
                        title: "Edit Route",
                        id: "edit-attributes",
                        icon: "pencil"
                    },
                    {
                        title: "Delete Route",
                        id: "delete-route",
                        icon: "trash"
                    }
                ]
            },
            symbol: {
                type: "simple-line",
                color: displayColor,
                width: "2px"
            }
        });

        createRouteBuffer(routeGraphic);
        existingRoutesLyr.add(routeGraphic);
    } catch (error) {
        console.error(`Could not display route "${routeName}":`, error);
        notify("danger", `Could not display route "${routeName}"`, errorMessage(error));
    }
}

function createRouteBuffer(routeGraphic) {
    const buffer = bufferOperator.bufferExecute(routeGraphic.geometry, 0.3, { unit: "nautical-miles" });
    if (!buffer) {
        throw new Error("Could not calculate the route protection buffer.");
    }

    routeBufferLyr.add(new Graphic({
        geometry: buffer,
        symbol: {
            type: "simple-fill",
            color: [250, 165, 20, 0.25],
            outline: {
                color: [0, 0, 0, 0.25],
                width: 1
            }
        },
        attributes: routeGraphic.attributes
    }));
}

export {
    saveNewRoute, saveRouteEdits, deleteRoute, routeNameExists,
    populateExistingRoutes, setRouteVisibility, findRouteGraphic, selectedRouteNames
};
