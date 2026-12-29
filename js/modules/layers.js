/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { authenticateUser } from "./userAuthentication.js";

const [FeatureLayer, GraphicsLayer, Map, Portal] = await $arcgis.import([
    "@arcgis/core/layers/FeatureLayer.js",
    "@arcgis/core/layers/GraphicsLayer.js",
    "@arcgis/core/Map.js",
    "@arcgis/core/portal/Portal.js"
]);

authenticateUser().then(async () => {
    const portal = new Portal({
        url: "https://cobecconsulting.maps.arcgis.com/"
    });

    await Promise.all([portal.load(), customElements.whenDefined("calcite-navigation-user")]);
    const user = portal.user;
    if (!user) {
        throw new Error("The portal did not return a signed-in user.");
    }
    Object.assign(document.getElementById("userId"), {
        username: user.username,
        fullName: user.fullName,
        thumbnail: user.thumbnailUrl
    });
}).catch((error) => {
    console.error("Could not load the ArcGIS portal user:", error);
});

    const airportsLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/1",
        title: "Airports",
        outFields: [
            "ARPT_ID",
            "ICAO_ID",
            "ARPT_NAME",
            "SITE_TYPE_CODE",
            "CITY",
            "STATE_CODE"
        ],
        elevationInfo: {
            mode: "on-the-ground"
        },
        popupTemplate: {
            title: "Airports",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "ARPT_ID",
                            label: "Identifier"
                        },
                        {
                            fieldName: "SITE_TYPE_CODE",
                            label: "Type"
                        },
                        {
                            fieldName: "ARPT_NAME",
                            label: "Name"
                        }
                    ]
                }
            ]
        },
        // renderer: {
        //     type: "unique-value",
        //     field: "TYPE_CODE",
        //     uniqueValueInfos: [
        //         {
        //             label: "Aerodrome",
        //             value: "A",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/aerodrome_civil.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "15px"
        //             }
        //         },
        //         {
        //             label: "Heliport",
        //             value: "H",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/heliport.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "15px"
        //             }
        //         },
        //         {
        //             label: "Seaplane Base",
        //             value: "C",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/seaplane_base.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "17.1875px"
        //             }
        //         },
        //         {
        //             label: "Ultralite",
        //             value: "U",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/ultralite_port.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "15px"
        //             }
        //         },
        //         {
        //             label: "Glider",
        //             value: "G",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/gliderport.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "15px"
        //             }
        //         },
        //         {
        //             label: "Balloonport",
        //             value: "B",
        //             symbol: {
        //                 type: "picture-marker",
        //                 url: "media/balloonport.png",
        //                 contentType: "image/png",
        //                 width: "15px",
        //                 height: "15px"
        //             }
        //         }
        //     ]
        // },
        minScale: 2500000,
        visible: false
    });

    const classAirspaceLyr = new FeatureLayer({
        url: "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Class_Airspace/FeatureServer/0",
        definitionExpression: "CLASS = 'C' OR CLASS = 'D'",
        outFields: [
            "IDENT",
            "ICAO_ID",
            "NAME",
            "TYPE_CODE",
            "CLASS",
            "LOCAL_TYPE",
            "LOWER_VAL",
            "UPPER_VAL"
        ],
        popupTemplate: {
            title: "Class Airspace",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "IDENT",
                            label: "Identifier"
                        },
                        {
                            fieldName: "TYPE_CODE",
                            label: "Type"
                        },
                        {
                            fieldName: "LOCAL_TYPE",
                            label: "Local Type"
                        },
                        {
                            fieldName: "ICAO_ID",
                            label: "ICAO ID"
                        }
                    ]
                }
            ]
        },
        renderer: {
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
        },
        visible: false
    });

    const fixesLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/3",
        title: "Fixes",
        popupTemplate: {
            title: "Fixes",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "FIX_ID",
                            label: "Identifier"
                        },
                        {
                            fieldName: "FIX_USE_CODE",
                            label: "Type"
                        }
                    ]
                }
            ]
        },
        labelingInfo: {
            labelExpressionInfo: { expression: "$feature.FIX_ID" },
            symbol: {
                type: "text",
                color: "#FFFFFF",
                haloSize: 2,
                haloColor: "#000000",
                font: { family: "Arial Unicode MS", size: 10, weight: "bold" }
            },
            labelPlacement: "above-left",
            minScale: 500000
        },
        // renderer: {
        //     type: "unique-value",
        //     field: "FIX_USE_CODE",
        //     defaultSymbol: {
        //         type: "simple-marker",
        //         size: 4,
        //         color: [0, 0, 0]
        //     },
        //     uniqueValueInfos: [
        //         {
        //             label: "Regular Public Transport",
        //             value: "RP",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [255, 0, 0]
        //             }
        //         },
        //         {
        //             label: "Waypoint",
        //             value: "WP",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [255, 180, 0]
        //             }
        //         },
        //         {
        //             label: "MR",
        //             value: "MR",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [200, 200, 200]
        //             }
        //         },
        //         {
        //             label: "Navigation Reference System",
        //             value: "NRS",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [255, 0, 0]
        //             }
        //         },
        //         {
        //             label: "MW",
        //             value: "MW",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [255, 158, 244]
        //             }
        //         },
        //         {
        //             label: "Computer Navigation Fix",
        //             value: "CN",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [181, 0, 161]
        //             }
        //         },
        //         {
        //             label: "RADAR",
        //             value: "RADAR",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [0, 207, 3]
        //             }
        //         },
        //         {
        //             label: "VFR",
        //             value: "VFR",
        //             symbol: {
        //                 type: "simple-marker",
        //                 size: 4,
        //                 color: [33, 52, 255]
        //             }
        //         }
        //     ]
        // },
        minScale: 1500000,
        visible: false
    });

    const uamFixes = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_FIX/FeatureServer/0", 
        title: "AAM Fixes",
        popupTemplate: {
            title: "{fix_id}",
            lastEditInfoEnabled: false
        },
        labelingInfo: {
            labelExpressionInfo: { expression: "$feature.fix_id" },
            symbol: {
                type: "text",
                color: "#FFFFFF",
                haloSize: 2,
                haloColor: "#000000",
                font: { family: "Arial Unicode MS", size: 10, weight: "bold" }
            },
            labelPlacement: "above-center",
            minScale: 500000
        },
        renderer: {
            type: "simple",
            symbol: {
                type: "simple-marker",
                style: "triangle",
                color: [0, 0, 0, 0],
                size: "12px",
                outline: {
                    color: [242, 0, 172],
                    width: 1
                }
            }
        },
        minScale: 1500000,
        visible: false
    })

    const navaidsLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/2",
        title: "NAVAIDS",
        popupTemplate: {
            title: "NAVAIDS",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "NAV_ID",
                            label: "Identifier"
                        },
                        {
                            fieldName: "CHAN",
                            label: "Channel"
                        },
                        {
                            fieldName: "NAS_USE_FLAG",
                            label: "NAS Use"
                        }
                    ]
                }
            ]
        },
        elevationInfo: {
            mode: "on-the-ground"
        },
        minScale: 1500000,
        visible: false
    });

    const obstaclesLyr = new FeatureLayer({
        url: "https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Digital_Obstacle_File/FeatureServer/0",
        title: "Obstacles",
        popupTemplate: {
            title: "Obstacles",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "Type_Code",
                            label: "Type"
                        },
                        {
                            fieldName: "OAS_Number",
                            label: "OAS Number"
                        },
                        {
                            fieldName: "Quantity",
                            label: "Quantity"
                        },
                        {
                            fieldName: "AMSL",
                            label: "AMSL"
                        }
                    ]
                }
            ]
        },
        renderer: {
            type: "simple",
            symbol: {
                type: "picture-marker",
                url: "media/obstacle.png",
                contentType: "image/png",
                width: "12px",
                height: "18.33px"
            }
        },
        labelingInfo: {
            symbol: {
                type: "text",
                color: "black",
                font: {
                    family: "Playfair Display",
                    size: 10,
                    weight: "normal"
                }
            },
            labelPlacement: "above-center",
            labelExpressionInfo: {
                expression: "$feature.AMSL + TextFormatting.NewLine + '(' + $feature.AGL + ')'"
            }
        },
        minScale: 500000,
        visible: false 
    });

    const vertiportsLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/Vertiport/FeatureServer/0",
        title: "Vertiports",
        popupTemplate: {
            title: "Vertiport",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "Name",
                            label: "Name"
                        }
                    ]
                }
            ]
        },
        renderer: {
            type: "simple",
            symbol: {
                type: "picture-marker",
                url: "media/vertiport.png",
                contentType: "image/png",
                width: "15px",
                height: "15px"
            }
        },
        minScale: 2500000
    });

    const editVertiLyr = new GraphicsLayer({
        title: "Proposed Vertiport",
        graphics: []
    });

    const existingRoutesLyr = new GraphicsLayer({
        title: "AAM Routes",
        graphics: []
    });

    const uamLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM/FeatureServer",
        title: "AAM Routes"
    });

    const LARoutesLyr = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/SWIM_gdb/FeatureServer/0",
        title: "LA Routes",
        renderer: {
            type: "unique-value",
            field: "ALT_RANGE_VAL",
            uniqueValueInfos: [
                {
                    label: "0-500ft",
                    value: 1,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [219, 0, 0]
                    }
                },{
                    label: "501-1000ft",
                    value: 2,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [220, 33, 22]
                    }
                },{
                    label: "1001-1500ft",
                    value: 3,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [222, 66, 44]
                    }
                },{
                    label: "1501-2000ft",
                    value: 4,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [224, 99, 66]
                    }
                },{
                    label: "2001-2500ft",
                    value: 5,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [225, 133, 88]
                    }
                },{
                    label: "2501-3000ft",
                    value: 6,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [227, 166, 110]
                    }
                },{
                    label: "3001-3500ft",
                    value: 7,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [229, 199, 132]
                    }
                },{
                    label: "3501-4000ft",
                    value: 8,
                    symbol: {
                        type: "simple-line",
                        width: "2px",
                        color: [231, 233, 154]
                    }
                }
            ]
        },
        popupTemplate: {
            title: "{route_name}",
            content: [
                {
                    type: "fields",
                    fieldInfos: [
                        {
                            fieldName: "airline",
                            label: "Airline"
                        },
                        {
                            fieldName: "aircraft_id",
                            label: "Aircraft ID"
                        },
                        {
                            fieldName: "aircraft_model",
                            label: "Aircraft Model"
                        },
                        {
                            fieldName: "departure_point_airport",
                            label: "Departure Facility"
                        },
                        {
                            fieldName: "arrival_point_airport",
                            label: "Arrival Facility"
                        }
                    ]
                }
            ],
        },
        visible: false
    });

    const lineGraphicsLyr = new GraphicsLayer({
        title: "Proposed Path",
        graphics: []
    });

    const pointGraphicsLyr = new GraphicsLayer({
        title: "Proposed Vertices",
        graphics: []
    });

    const routeBufferLyr = new GraphicsLayer({
        title: "Route Protection - 0.6nm",
        graphics: []
    });

    const routeEditGraphicLyr = new GraphicsLayer({
        title: "Editable Route",
        graphics: [],
        listMode: "hide"
    });

    const adsbMessages = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/ADSB_20241001/FeatureServer/0",
        title: "ADSB Messages",
        listMode: "hide"
    });

    const adsbTracks = new FeatureLayer({
        url: "https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/ADSB_20241001/FeatureServer/1",
        title: "ADSB Flight Tracks"
    });

    const map = new Map({
        basemap: "dark-gray-vector",
        ground: "world-elevation",
        layers: [
            navaidsLyr,
            obstaclesLyr,
            fixesLyr,
            uamFixes,
            airportsLyr,
            classAirspaceLyr,
            vertiportsLyr,
            routeBufferLyr,
            existingRoutesLyr,
            routeEditGraphicLyr,
            LARoutesLyr,
            adsbTracks
        ]
    });

    const layers = {
            airportsLyr: airportsLyr,
            classAirspaceLyr: classAirspaceLyr,
            fixesLyr: fixesLyr,
            uamFixes: uamFixes,
            navaidsLyr: navaidsLyr,
            obstaclesLyr: obstaclesLyr,
            vertiportsLyr: vertiportsLyr,
            existingRoutesLyr: existingRoutesLyr,
            uamLyr: uamLyr,
            LARoutesLyr: LARoutesLyr,
            adsbMessages: adsbMessages,
            adsbTracks: adsbTracks
    };
    const graphicsLayers = {
            editVertiLyr: editVertiLyr,
            lineGraphicsLyr: lineGraphicsLyr,
            pointGraphicsLyr: pointGraphicsLyr,
            routeBufferLyr: routeBufferLyr,
            routeEditGraphicLyr: routeEditGraphicLyr
    };

export { map, layers, graphicsLayers };
