/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { mapElement, mapView } from "./mapConfiguration.js";
import { layers, graphicsLayers } from "./layers.js";
import { elevationProfile, elevationProfile3D, setProfileChartVisible } from "./elevationProfile.js";

const [Point, Polyline, Graphic, lengthOperator, bufferOperator] = await $arcgis.import([
    "@arcgis/core/geometry/Point.js",
    "@arcgis/core/geometry/Polyline.js",
    "@arcgis/core/Graphic.js",
    "@arcgis/core/geometry/operators/geodeticLengthOperator.js",
    "@arcgis/core/geometry/operators/bufferOperator.js"
]);

await lengthOperator.geodeticLengthLoad();

const { uamLyr, existingRoutesLyr } = layers;
const { pointGraphicsLyr, routeBufferLyr } = graphicsLayers;
const pendingRoutes = new Map();

function routeLength(polyline) {
    return lengthOperator.geodeticLengthExecute(polyline, { unit: "nautical-miles" }).toFixed(2);
}

    function nextTableRow(vertice) {
        // Create a point object with the easting/northing to be able to grab the decimal lat/long
        let point = new Point({
            x: vertice[0],
            y: vertice[1],
            z: vertice[2],
            spatialReference: mapView.spatialReference
        });

        // Create the table row and cells
        let nextRow = $("#waypoint-table tbody")[0].insertRow(-1);
        let nextPoint = nextRow.insertCell(0);
        let nextX = nextRow.insertCell(1);
        let nextY = nextRow.insertCell(2);
        let nextZ = nextRow.insertCell(3);
        let nextNav = nextRow.insertCell(4);

        // Popuplate the table cells
        nextPoint.innerHTML = nextRow.rowIndex;
        nextX.innerHTML = point.longitude.toFixed(6);
        nextY.innerHTML = point.latitude.toFixed(6);
        nextZ.innerHTML = (point.z * 3.281).toFixed(0);
        nextNav.innerHTML = vertice[3];

        // Make the X/Y/Z cells editabled in case they need to move slightly and change altitude
        nextX.setAttribute("contentEditable", "true");
        nextY.setAttribute("contentEditable", "true");
        nextZ.setAttribute("contentEditable", "true");
        nextNav.setAttribute("contentEditable", "true");
    }

    function drawPrelimPath(points, lineColor) {
        // Clear any existing graphics from the view
        mapView.graphics.removeAll();

        // Create a polyline geometry using the points array
        let polyline = new Polyline({
            hasZ: true,
            spatialReference: mapView.spatialReference,
            paths: points
        });

        // Create a new graphic in the view using the polyline geometry
        let graphic = new Graphic({
            geometry: polyline,
            symbol: {
                type: "simple-line",
                color: lineColor,
                width: "3",
                style: "short-dash"
            }
        });

        // Add the graphic to the view
        mapView.graphics.add(graphic);
        
        // Set the graphic as the line for the elevation profile
        elevationProfile.geometry = graphic.geometry;
    }

    async function saveNewRoute(points, lineColor) {
        const routeNameInput = document.getElementById("route-name");
        const route_name = routeNameInput.value.trim();
        if (!route_name || points.length < 2) {
            routeNameInput.status = route_name ? "idle" : "invalid";
            throw new Error("A route requires a name and at least two waypoints.");
        }
        routeNameInput.status = "idle";
        let addPoints = [];
        let path = [];
        let point_seq = 10;

        for (let p of points) {
            path.push([p[0], p[1], p[2]]);
        }

        let polyline = new Polyline({
            paths: [path],
            hasZ: true,
            spatialReference: mapView.spatialReference
        });

        const profileLine = new Graphic({
            geometry: polyline
        });

        elevationProfile.geometry = profileLine.geometry;
        setProfileChartVisible(elevationProfile, true);

        // Calculate the distance of the route
        let distance = routeLength(polyline);

        // Loop through the line vertices and create new point graphics for each
        for (let p of points) {
            let point = new Point({
                x: p[0],
                y: p[1],
                z: p[2],
                spatialReference: { wkid: 3857 }
            });          

            let pointGraphic = new Graphic({
                geometry: point,
                attributes: {
                    "route_name": route_name,
                    "departing_fac": $("#route-dep")[0].value,
                    "arriving_fac": $("#route-arr")[0].value,
                    "display_color": lineColor,
                    "latitude": p[1],
                    "longitude": p[0],
                    "altitude": p[2],
                    "nav_id": p[3],
                    "distance": distance,
                    "point_seq": point_seq,
                    "unique_id": route_name + "_" + point_seq
                }
            });

            addPoints.push(pointGraphic);

            point_seq += 10;
        }

        // Send the collection of points as adds to the feature service
        const edits = {
            addFeatures: addPoints
        };

        // Send the edits to the server and then update the view
        return uamLyr.applyEdits(edits)
            .then((r) => {
                const failed = r.addFeatureResults.find((result) => result.error);
                if (failed) {
                    throw failed.error;
                }

                // Start array of oid's to display
                let selectedArr = [route_name];

                // Add any additional selected oid's to the array
                for (let i of $("#existing-routes")[0].selectedItems) {
                    selectedArr.push(i.label);
                }

                $("#route-name")[0].value = "";
                $("#route-arr")[0].value = "";
                $("#route-dep")[0].value = "";
                
                // Close modal
                // Reset vertices, sketch, table
                $("#route-save-modal")[0].open = false;
                $("#waypoint-table tbody tr").remove();
                $("#waypoint-list").css("display", "none");
                $("#save")[0].disabled = true;
                $("#route-toolbar").css("display", "none");

                pointGraphicsLyr.removeAll();

                routeBufferLyr.removeAll();

                mapView.graphics.removeAll();

                // Delete the current list of existing routes
                $("#existing-routes").empty();
                // Repopulate existing routes list with new values after 1 second delay
                setTimeout(() => {
                    populateExistingRoutes(selectedArr);
                }, 1000);
            });
    }

    function saveRouteEdits(points) {
        let addPoints = [];
        let updatePoints = [];
        let deletePoints = [];
        let routeName = $("#form-route-name")[0].value;
        let depFac = $("#depart-fac")[0].value;
        let arrFac = $("#arrive-fac")[0].value;
        let displayColor = $("#display-color")[0].value;
        let point_seq = 10;

        let query = {
            where: routeNameWhere(routeName),
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        }

        return uamLyr.queryFeatures(query)
            .then((r) => {
                console.log(r);

                if (r.features.length < points.length) {
                    for (let i=0; i<r.features.length; i++) {
                        let path = [];
    
                        for (let p of points) {
                            path.push([p[0], p[1], p[2]]);
                        }
                
                        let polyline = new Polyline({
                            paths: [path],
                            hasZ: true,
                            spatialReference: { wkid: 4326 }
                        });
                
                        // Calculate the distance of the route
                        let distance = routeLength(polyline);
    
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }

                    for (let i=r.features.length; i<points.length; i++) {
                        let path = [];
    
                        for (let p of points) {
                            path.push([p[0], p[1], p[2]]);
                        }
                
                        let polyline = new Polyline({
                            paths: [path],
                            hasZ: true,
                            spatialReference: { wkid: 4326 }
                        });
                
                        // Calculate the distance of the route
                        let distance = routeLength(polyline);
                        
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        addPoints.push(pointGraphic);

                        point_seq += 10; 
                    }

                } else if (r.features.length > points.length) {
                    const difference = Math.abs(r.features.length - points.length);
                    for (let i=r.features.length-1; i>=r.features.length-difference; i--) {
                        let p = {
                            objectId: r.features[i].attributes.OBJECTID
                        };
                        deletePoints.push(p);
                    }

                    let path = [];

                    for (let p of points) {
                        path.push([p[0], p[1], p[2]]);
                    }
            
                    let polyline = new Polyline({
                        paths: [path],
                        hasZ: true,
                        spatialReference: { wkid: 4326 }
                    });
            
                    // Calculate the distance of the route
                    let distance = routeLength(polyline);

                    for (let i=0; i<points.length; i++) {
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }
                } else if (r.features.length == points.length) {

                    let path = [];

                    for (let p of points) {
                        path.push([p[0], p[1], p[2]]);
                    }
            
                    let polyline = new Polyline({
                        paths: [path],
                        hasZ: true,
                        spatialReference: { wkid: 4326 }
                    });
            
                    // Calculate the distance of the route
                    let distance = routeLength(polyline);

                    for (let i=0; i<points.length; i++) {
                        let point = new Point({
                            x: points[i][0],
                            y: points[i][1], 
                            z: points[i][2],
                            spatialReference: { wkid: 4326 }
                        });        

                        let pointGraphic = new Graphic({
                            geometry: point,
                            attributes: {
                                "OBJECTID": r.features[i].attributes.OBJECTID,
                                "route_name": routeName,
                                "departing_fac": depFac,
                                "arriving_fac": arrFac,
                                "display_color": displayColor,
                                "latitude": points[i][1],
                                "longitude": points[i][0],
                                "altitude": points[i][2] * 3.281,
                                "nav_id": points[i][3],
                                "distance": distance,
                                "point_seq": point_seq,
                                "unique_id": routeName + "_" + point_seq
                            }
                        });
                        updatePoints.push(pointGraphic);

                        point_seq += 10;
                    }
                }

                let edits = {
                    addFeatures: addPoints,
                    updateFeatures: updatePoints,
                    deleteFeatures: deletePoints
                }

                return uamLyr.applyEdits(edits)
                    .then((r) => {
                        const failed = [...r.addFeatureResults, ...r.updateFeatureResults, ...r.deleteFeatureResults]
                            .find((result) => result.error);
                        if (failed) {
                            throw failed.error;
                        }
                        setRouteVisibility(routeName, false);
                        return setRouteVisibility(routeName, true);
                    });
            });
    }

    function deleteRoute(routeName) {
        let deletePoints = [];

        let selectedArr = [];

        for (let i of $("#existing-routes")[0].selectedItems) {
            if (i.label != routeName) {
                selectedArr.push(i.label);
            };
        }

        let query = {
            where: routeNameWhere(routeName),
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        }

        uamLyr.queryFeatures(query)
            .then((r) => {
                for (let feature of r.features) {
                    let p = {
                        objectId: feature.attributes.OBJECTID
                    };
                    deletePoints.push(p);
                }

                console.log(deletePoints);

                let edits = {
                    deleteFeatures: deletePoints
                }

                return uamLyr.applyEdits(edits)
                    .then((r) => {
                        const failed = r.deleteFeatureResults.find((result) => result.error);
                        if (failed) {
                            throw failed.error;
                        }

                        for (const profile of [elevationProfile, elevationProfile3D]) {
                            profile.geometry = null;
                            setProfileChartVisible(profile, false);
                        }
                
                        $("#waypoint-table tbody tr").remove();
                        $("#waypoint-list").css("display", "none");
                        $("#edit-form").css("display", "none");
                        $("#right-panel-heading").css("display", "block");

                        pointGraphicsLyr.removeAll();
        
                        routeBufferLyr.removeAll();
        
                        mapView.graphics.removeAll();

                        mapElement.closePopup();

                        // Delete the current list of existing routes
                        $("#existing-routes").empty();
                        // Repopulate existing routes list with new values after 1 second delay
                        setTimeout(() => {
                            populateExistingRoutes(selectedArr);
                        }, 1000);
                    });
                
            }).catch((error) => {
                console.error(`Could not delete route "${routeName}":`, error);
            });
    }

    function populateExistingRoutes(selectedItems) {
        pendingRoutes.clear();
        existingRoutesLyr.removeAll();
        routeBufferLyr.removeAll();

        const query = {
            where: "1=1",
            outFields: ["*"],
            hasZ: true,
            returnGeometry: true
        };

        const list = document.getElementById("existing-routes");
        list.loading = true;
        uamLyr.queryFeatures(query)
            .then((results) => {
                list.replaceChildren();
                const uniqueRoutes = new Set();
                for (let feature of results.features) {
                    const routeName = feature.attributes.route_name;
                    if (uniqueRoutes.has(routeName)) {
                        continue;
                    }
                    uniqueRoutes.add(routeName);
                    const item = document.createElement("calcite-list-item");
                    item.setAttribute("label", routeName);
                    item.setAttribute("description", `Distance: ${feature.attributes.distance} nautical miles`);
                    const selected = selectedItems.includes(routeName);
                    item.toggleAttribute("selected", selected);
                    list.append(item);
                    if (selected) {
                        setRouteVisibility(routeName, true);
                    }
                }
            }).catch((error) => {
                console.error("Could not load the existing routes:", error);
            }).finally(() => {
                list.loading = false;
            });
    }

    function routeNameWhere(routeName) {
        return `route_name = '${routeName.replaceAll("'", "''")}'`;
    }

    async function setRouteVisibility(routeName, selected) {
        if (!selected) {
            pendingRoutes.delete(routeName);
            for (const layer of [existingRoutesLyr, routeBufferLyr]) {
                layer.removeMany(layer.graphics.filter((graphic) => graphic.attributes.route_name === routeName).toArray());
            }
            return;
        }
        if (pendingRoutes.has(routeName) || existingRoutesLyr.graphics.some((graphic) => graphic.attributes.route_name === routeName)) {
            return;
        }
        const request = Symbol();
        pendingRoutes.set(routeName, request);
        let query = {
            where: routeNameWhere(routeName),
            returnZ: true,
            returnGeometry: true,
            outSpatialReference: mapView.spatialReference,
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        };

        try {
                const results = await uamLyr.queryFeatures(query);
                if (pendingRoutes.get(routeName) !== request) {
                    return;
                }
                if (results.features.length < 2) {
                    throw new Error("The route has fewer than two waypoints.");
                }
                let paths = [],
                    navIds = [],
                    route_name = results.features[0].attributes.route_name,
                    distance = results.features[0].attributes.distance,
                    depFac = results.features[0].attributes.departing_fac,
                    arrFac = results.features[0].attributes.arriving_fac,
                    displayColor = results.features[0].attributes.display_color;

                for (let feature of results.features) {
                    paths.push([feature.geometry.x, feature.geometry.y, feature.geometry.z]);
                    navIds.push(feature.attributes.nav_id);
                }

                let route = new Polyline({
                    hasZ: true,
                    paths: paths,
                    spatialReference: mapView.spatialReference
                });

                let popupText = `<table>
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

                let routeGraphic = new Graphic({
                    geometry: route,
                    attributes: {
                        route_name: route_name,
                        departing_fac: depFac,
                        arriving_fac: arrFac,
                        navReference: navIds,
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
        } finally {
            if (pendingRoutes.get(routeName) === request) {
                pendingRoutes.delete(routeName);
            }
        }
    }

    function createRouteBuffer(routeGraphic) {

        const buffer = bufferOperator.bufferExecute(routeGraphic.geometry, 0.3, { unit: "nautical-miles" });
        if (!buffer) {
            throw new Error("Could not calculate the route protection buffer.");
        }
        
        let bufferGraphic = new Graphic({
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
        });

        routeBufferLyr.add(bufferGraphic);
    }

export { nextTableRow, drawPrelimPath, saveNewRoute, populateExistingRoutes, saveRouteEdits, setRouteVisibility, deleteRoute };
