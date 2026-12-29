/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { mapView } from "./mapConfiguration.js";
import { layers, graphicsLayers } from "./layers.js";
import { notify, errorMessage } from "./notifications.js";
import { getElement } from "../dom.js";
import type { FeatureEditResult } from "@arcgis/core/editing/types.js";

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
const pendingRoutes = new Map<string, { token: object; request: Promise<void> }>();

interface RouteInput {
    name: string;
    departing: string;
    arriving: string;
    color: string;
    points: [x: number, y: number, altitudeMeters: number, referenceId: string][];
}

function routeLength(polyline: InstanceType<typeof Polyline>) {
    return lengthOperator.geodeticLengthExecute(polyline, { unit: "nautical-miles" }).toFixed(2);
}

function routeNameWhere(routeName: string) {
    return `route_name = '${routeName.replaceAll("'", "''")}'`;
}

function throwFirstEditError(results: FeatureEditResult[]) {
    const failed = results.find((result) => result.error);
    if (failed) {
        throw failed.error;
    }
}

async function routeNameExists(routeName: string) {
    const name = routeName.replaceAll("'", "''").toUpperCase();
    const count = await uamLyr.queryFeatureCount({ where: `UPPER(route_name) = '${name}'` });
    return count > 0;
}

// points: [x, y, z, navId] in the map's Web Mercator coordinates, z in meters.
async function saveNewRoute({ name, departing, arriving, color, points }: RouteInput) {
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
async function saveRouteEdits({ name, departing, arriving, color, points }: RouteInput) {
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

    const addFeatures: InstanceType<typeof Graphic>[] = [];
    const updateFeatures: InstanceType<typeof Graphic>[] = [];
    points.forEach((p, index) => {
        const point_seq = (index + 1) * 10;
        const attributes = {
            ...(features[index] ? { OBJECTID: features[index].attributes.OBJECTID } : {}),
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

async function deleteRoute(routeName: string) {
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
    return getElement("existing-routes", "calcite-list").selectedItems.map((item) => item.label);
}

function createRouteAction(action: "zoom" | "edit" | "delete", icon: HTMLElementTagNameMap["calcite-action"]["icon"], text: string) {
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

    const list = getElement("existing-routes", "calcite-list");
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
            items.push({ item, routeName });
        }
        list.replaceChildren(...items.map(({ item }) => item));
        await Promise.all(items.filter(({ item }) => item.selected).map(({ routeName }) => setRouteVisibility(routeName, true)));
    } catch (error) {
        console.error("Could not load the existing routes:", error);
        notify("danger", "Could not load routes", errorMessage(error));
    } finally {
        list.loading = false;
    }
}

function findRouteGraphic(routeName: string) {
    return existingRoutesLyr.graphics.find((graphic) => graphic.attributes.route_name === routeName);
}

// Resolves when the route is drawn (or removed). Concurrent requests for one route share a load.
function setRouteVisibility(routeName: string, selected: boolean) {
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
    const pending = pendingRoutes.get(routeName);
    if (pending) {
        return pending.request;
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

async function loadRoute(routeName: string, token: object) {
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
            paths: [results.features.map(({ geometry }) => {
                if (geometry?.type !== "point") {
                    throw new Error("A saved route contains a waypoint without point geometry.");
                }
                return geometry.z == null ? [geometry.x, geometry.y] : [geometry.x, geometry.y, geometry.z];
            })],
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
                        type: "button",
                        title: "Edit Route",
                        id: "edit-attributes",
                        icon: "pencil"
                    },
                    {
                        type: "button",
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

function createRouteBuffer(routeGraphic: InstanceType<typeof Graphic>) {
    const { geometry } = routeGraphic;
    if (!geometry) {
        throw new Error("Cannot buffer a route without geometry.");
    }
    const buffer = bufferOperator.bufferExecute(geometry, 0.3, { unit: "nautical-miles" });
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
