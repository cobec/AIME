/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

define([
    "js/modules/mapConfiguration.js",
    "js/modules/layers.js",
    "esri/geometry/Point",
    "esri/geometry/Polyline",
    "esri/geometry/Multipoint",
    "esri/Graphic",
    "esri/geometry/geometryEngine"
], (mapConfiguration, layerConfiguration, Point, Polyline, Multipoint, Graphic, geometryEngine) => {

    // Pull variables from other modules as needed
    const mapView = mapConfiguration.mapView;
    const sceneView = mapConfiguration.sceneView;
    const uamLyr = layerConfiguration.layers.uamLyr;
    const existingRoutesLyr = layerConfiguration.layers.existingRoutesLyr;
    const pointGraphicsLyr = layerConfiguration.graphicsLayers.pointGraphicsLyr;
    const routeBufferLyr = layerConfiguration.graphicsLayers.routeBufferLyr;

    mapView.when(() => {
        elevationProfile = mapView.elevationProfile;
    });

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

    function drawPrelimPath(points, lineColor, elevationProfile) {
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
        elevationProfile.input = graphic;
    }

    function saveNewRoute(points, lineColor) {
        let addPoints = [];
        let path = [];
        let point_seq = 10;
        let route_name = $("#route-name")[0].value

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

        elevationProfile.input = profileLine;
        elevationProfile.visibleElements.legend = true;
        elevationProfile.visibleElements.chart = true;

        // Calculate the distance of the route
        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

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
        uamLyr.applyEdits(edits)
            .then((r) => {
                console.log(r);

                // Start array of oid's to display
                let selectedArr = [route_name];

                // Add any additional selected oid's to the array
                for (let i of $("#existing-routes")[0].selectedItems) {
                    selectedArr.push(i.label);
                }

                // Create the expression that has the oid's wrapped in quotes and joined by a comma
                let expression = "route_name IN (" + selectedArr.map(routeName => `'${routeName}'`).join(",") + ")";
                existingRoutesLyr.definitionExpression = expression;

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

                multipointVertices = [];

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
        let routeName = $("#edit-route-name")[0].value;
        let depFac = $("#depart-fac")[0].value;
        let arrFac = $("#arrive-fac")[0].value;
        let displayColor = $("#display-color")[0].value;
        let point_seq = 10;

        let query = {
            where: `route_name = '${routeName}'`,
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        }

        uamLyr.queryFeatures(query)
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
                        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);
    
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
                        let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);
                        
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
                    let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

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
                    let distance = geometryEngine.geodesicLength(polyline, "nautical-miles").toFixed(2);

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

                uamLyr.applyEdits(edits)
                    .then((r) => {
                        console.log(r);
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
            where: `route_name = '${routeName}'`,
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

                uamLyr.applyEdits(edits)
                    .then((r) => {
                        console.log(r);

                        elevationProfile.input = [];
                        elevationProfile.visibleElements.legend = false;
                        elevationProfile.visibleElements.chart = false;
                
                        $("#waypoint-table tbody tr").remove();
                        $("#waypoint-list").css("display", "none");
                        $("#edit-form").css("display", "none");
                        $("#right-panel-heading").css("display", "block");

                        pointGraphicsLyr.removeAll();
        
                        routeBufferLyr.removeAll();
        
                        mapView.graphics.removeAll();

                        mapView.popup.close();

                        // Delete the current list of existing routes
                        $("#existing-routes").empty();
                        // Repopulate existing routes list with new values after 1 second delay
                        setTimeout(() => {
                            populateExistingRoutes(selectedArr);
                        }, 1000);
                    });
                
            })
    }

    function populateExistingRoutes(selectedItems) {
        existingRoutesLyr.removeAll();

        const query = {
            where: "1=1",
            outFields: ["*"],
            hasZ: true,
            returnGeometry: true
        };

        uamLyr.queryFeatures(query)
            .then((results) => {
                const uniqueRoutes = new Set();
                for (let feature of results.features) {
                    const routeName = feature.attributes.route_name;
                    if(!uniqueRoutes.has(routeName)) {
                        if (selectedItems.includes(routeName)) {
                            uniqueRoutes.add(routeName);

                            $("#existing-routes").append(
                                "<calcite-list-item selected value='" + feature.attributes.OBJECTID + "' label='" + feature.attributes.route_name + "' description='Distance: " + feature.attributes.distance + " nautical miles'></calcite-list-item>"
                            );

                            createSelectedRoute(routeName);
                        } else {
                            uniqueRoutes.add(routeName);

                            $("#existing-routes").append(
                                "<calcite-list-item value='" + feature.attributes.OBJECTID + "' label='" + feature.attributes.route_name + "' description='Distance: " + feature.attributes.distance + " nautical miles'></calcite-list-item>"
                            );
                        }
                    }
                }
                $("#existing-routes")[0].loading = false;
            });
    }

    function createSelectedRoute(routeName) {
        let query = {
            where: `route_name = '${routeName}'`,
            returnZ: true,
            returnGeometry: true,
            outFields: ["*"],
            orderByFields: ["point_seq ASC"]
        };

        uamLyr.queryFeatures(query)
            .then((results) => {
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
                                className: "esri-icon-edit"
                            },
                            {
                                title: "Delete Route",
                                id: "delete-route", 
                                className: "esri-icon-trash"
                            }
                        ]
                    },
                    symbol: {
                        type: "simple-line",
                        color: displayColor,
                        width: "2px"
                    }
                });

                let existingGraphic = isRouteDrawn(existingRoutesLyr, routeGraphic);
                if (existingGraphic) {
                    existingRoutesLyr.remove(existingGraphic);
                    createRouteBuffer(routeGraphic);
                } else {
                    existingRoutesLyr.add(routeGraphic);
                    createRouteBuffer(routeGraphic);
                }
            });

    }

    function isRouteDrawn(graphicsLayer, graphic) {
        return graphicsLayer.graphics.items.find(function(g) {
            return JSON.stringify(g.attributes) == JSON.stringify(graphic.attributes) &&
                   JSON.stringify(g.geometry) == JSON.stringify(graphic.geometry);
        })
    }

    function createRouteBuffer(routeGraphic) {

        const buffer = geometryEngine.buffer(routeGraphic.geometry, 0.3, "nautical-miles");
        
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

        let existingBuffer = isBufferDrawn(routeBufferLyr, bufferGraphic);
        if (existingBuffer) {
            routeBufferLyr.remove(existingBuffer);
        } else {
            routeBufferLyr.add(bufferGraphic);
        }
    }

    function isBufferDrawn(routeBufferLyr, bufferGraphic) {
        return routeBufferLyr.graphics.items.find(function(g) {
            return JSON.stringify(g.attributes) == JSON.stringify(bufferGraphic.attributes) &&
            JSON.stringify(g.geometry) == JSON.stringify(bufferGraphic.geometry);
        })
    }

    return {
        nextTableRow: nextTableRow,
        drawPrelimPath: drawPrelimPath,
        saveNewRoute: saveNewRoute,
        populateExistingRoutes: populateExistingRoutes,
        saveRouteEdits: saveRouteEdits,
        createSelectedRoute: createSelectedRoute,
        deleteRoute: deleteRoute
    }
})
