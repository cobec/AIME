/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import ArcGISMap from "@arcgis/core/Map.js";
import Basemap from "@arcgis/core/Basemap.js";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer.js";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer.js";
import type { SolidEdges3DProperties } from "@arcgis/core/symbols/edges/SolidEdges3D.js";

const MEDIA_URL = `${import.meta.env.BASE_URL}media/`;

/**
 * Builds the AIME map with every operational layer. Called once per map page
 * (a destroyed view destroys its Map, so this is deliberately not a singleton).
 */
export function createAimeMap() {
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
    //                 url: `${MEDIA_URL}aerodrome_civil.png`,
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
    //                 url: `${MEDIA_URL}heliport.png`,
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
    //                 url: `${MEDIA_URL}seaplane_base.png`,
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
    //                 url: `${MEDIA_URL}ultralite_port.png`,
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
    //                 url: `${MEDIA_URL}gliderport.png`,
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
    //                 url: `${MEDIA_URL}balloonport.png`,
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
      defaultSymbol: {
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
    labelingInfo: [{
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
    }],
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
    labelingInfo: [{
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
    }],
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
        url: `${MEDIA_URL}obstacle.png`,
        width: "12px",
        height: "18.33px"
      }
    },
    labelingInfo: [{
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
    }],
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
        url: `${MEDIA_URL}vertiport.png`,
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

  const routeCorridorLyr = new GraphicsLayer({
    title: "Route Protection - 0.6nm, ±500 ft",
    elevationInfo: { mode: "absolute-height" },
    visible: false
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

  const map = new ArcGISMap({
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
      routeCorridorLyr,
      existingRoutesLyr,
      routeEditGraphicLyr,
      LARoutesLyr,
      adsbTracks
    ]
  });

  // Holds the polygon drawn for the airspace cross-section; added last so it draws on top.
  const airspaceWindow = new GraphicsLayer({
    title: "Airspace Window"
  });
  map.layers.add(airspaceWindow);

  // Marks the point under the pointer on the route elevation profile.
  const profileHoverLyr = new GraphicsLayer({
    title: "Elevation Profile Location",
    elevationInfo: { mode: "absolute-height" },
    listMode: "hide"
  });
  map.layers.add(profileHoverLyr);

  const layers = {
    airportsLyr,
    classAirspaceLyr,
    fixesLyr,
    uamFixes,
    navaidsLyr,
    obstaclesLyr,
    vertiportsLyr,
    existingRoutesLyr,
    uamLyr,
    LARoutesLyr,
    adsbMessages,
    adsbTracks
  };
  // pointGraphicsLyr is intentionally not in the map: the draw SketchViewModel manages it.
  const graphicsLayers = {
    editVertiLyr,
    lineGraphicsLyr,
    pointGraphicsLyr,
    routeBufferLyr,
    routeCorridorLyr,
    routeEditGraphicLyr,
    airspaceWindow,
    profileHoverLyr
  };

  return { map, layers, graphicsLayers };
}

export type AimeMap = ReturnType<typeof createAimeMap>;
export type AimeLayers = AimeMap["layers"];
export type AimeGraphicsLayers = AimeMap["graphicsLayers"];

/** Basemap for each view: a portal 3D basemap for the scene, dark gray vector for 2D. */
export function basemapFor(is3D: boolean) {
  return is3D ? new Basemap({
    portalItem: { id: "0560e29930dc4d5ebeb58c635c0909c9" }
  }) : "dark-gray-vector";
}

/** Flat outlines for class C/D airspace in the 2D map. */
export function apply2DAirspaceSymbology(classAirspaceLyr: FeatureLayer) {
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
    defaultSymbol: {
      type: "simple-fill",
      style: "none",
      outline: {
        color: [0,0,0,1],
        width: "1px"
      }
    }
  };
}

/** Extrudes class C/D airspace from its lower to upper altitude in the 3D scene. */
export function apply3DAirspaceSymbology(classAirspaceLyr: FeatureLayer) {
  const edges: SolidEdges3DProperties & { type: "solid" } = {
    type: "solid", color: [50,50,50,0.25]
  };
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
              edges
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
              edges
            }
          ]
        }
      }
    ],
    visualVariables: [
      {
        type: "size",
        valueExpression: "Number($feature.UPPER_VAL) - Number($feature.LOWER_VAL)",
        valueUnit: "feet"
      }
    ]
  };
}