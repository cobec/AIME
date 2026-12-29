/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import type SpatialReference from '@arcgis/core/geometry/SpatialReference.js';
import { bufferExecute } from '@arcgis/core/geometry/operators/bufferOperator.js';
import { geodeticLengthExecute, geodeticLengthLoad } from '@arcgis/core/geometry/operators/geodeticLengthOperator.js';
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type { FeatureEditResult } from '@arcgis/core/editing/types.js';
import LineSymbol3D from '@arcgis/core/symbols/LineSymbol3D.js';
import type { RouteInput, RouteSummary } from '../types/aime.types';
import { protectionHalfHeightFt, protectionHalfWidthNm } from './route-protection-overlap.service';

const lengthOperatorReady = geodeticLengthLoad();
const routeProtectionColor = [64, 190, 240, 0.25];

function routeLength(polyline: Polyline) {
  return geodeticLengthExecute(polyline, { unit: 'nautical-miles' }).toFixed(2);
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

/** Whether a saved route already uses this name (case-insensitive). */
export async function routeNameExists(uamLyr: FeatureLayer, routeName: string) {
  const name = routeName.replaceAll("'", "''").toUpperCase();
  const count = await uamLyr.queryFeatureCount({ where: `UPPER(route_name) = '${name}'` });
  return count > 0;
}

/** Saves a new route. points: [x, y, z, navId] in the map's Web Mercator coordinates, z in meters. */
export async function saveNewRoute(
  uamLyr: FeatureLayer,
  spatialReference: SpatialReference,
  { name, departing, arriving, color, points }: RouteInput,
) {
  if (!name || points.length < 2) {
    throw new Error('A route requires a name and at least two waypoints.');
  }
  await lengthOperatorReady;

  const polyline = new Polyline({
    paths: [points.map(([x, y, z]) => [x, y, z])],
    hasZ: true,
    spatialReference,
  });
  const distance = routeLength(polyline);

  const addFeatures = points.map((p, index) => {
    const point_seq = (index + 1) * 10;
    return new Graphic({
      geometry: new Point({
        x: p[0],
        y: p[1],
        z: p[2],
        spatialReference: { wkid: 3857 },
      }),
      attributes: {
        'route_name': name,
        'departing_fac': departing,
        'arriving_fac': arriving,
        'display_color': color,
        'latitude': p[1],
        'longitude': p[0],
        'altitude': p[2],
        'nav_id': p[3],
        'distance': distance,
        'point_seq': point_seq,
        'unique_id': name + '_' + point_seq,
      },
    });
  });

  const result = await uamLyr.applyEdits({ addFeatures });
  throwFirstEditError(result.addFeatureResults);
}

/**
 * Saves changes to an existing route. points: [longitude, latitude, z, navId], z in meters.
 * Existing point features are reused in sequence order, extra waypoints are added, and
 * leftover point features are deleted.
 */
export async function saveRouteEdits(uamLyr: FeatureLayer, { name, departing, arriving, color, points }: RouteInput) {
  if (points.length < 2) {
    throw new Error('A route requires at least two waypoints.');
  }
  await lengthOperatorReady;

  const { features } = await uamLyr.queryFeatures({
    where: routeNameWhere(name),
    outFields: ['*'],
    orderByFields: ['point_seq ASC'],
  });

  const polyline = new Polyline({
    paths: [points.map(([x, y, z]) => [x, y, z])],
    hasZ: true,
    spatialReference: { wkid: 4326 },
  });
  const distance = routeLength(polyline);

  const addFeatures: Graphic[] = [];
  const updateFeatures: Graphic[] = [];
  points.forEach((p, index) => {
    const point_seq = (index + 1) * 10;
    const attributes = {
      ...(features[index] ? { OBJECTID: features[index].attributes.OBJECTID } : {}),
      'route_name': name,
      'departing_fac': departing,
      'arriving_fac': arriving,
      'display_color': color,
      'latitude': p[1],
      'longitude': p[0],
      'altitude': p[2] * 3.281,
      'nav_id': p[3],
      'distance': distance,
      'point_seq': point_seq,
      'unique_id': name + '_' + point_seq,
    };
    const existing = features[index];
    const graphic = new Graphic({
      geometry: new Point({ x: p[0], y: p[1], z: p[2], spatialReference: { wkid: 4326 } }),
      attributes,
    });
    (existing ? updateFeatures : addFeatures).push(graphic);
  });
  const deleteFeatures = features.slice(points.length).map((feature) => ({ objectId: feature.attributes.OBJECTID }));

  const result = await uamLyr.applyEdits({ addFeatures, updateFeatures, deleteFeatures });
  throwFirstEditError([...result.addFeatureResults, ...result.updateFeatureResults, ...result.deleteFeatureResults]);
}

/** Deletes every point feature of a route. */
export async function deleteRoute(uamLyr: FeatureLayer, routeName: string) {
  const { features } = await uamLyr.queryFeatures({
    where: routeNameWhere(routeName),
    outFields: ['OBJECTID'],
  });
  const result = await uamLyr.applyEdits({
    deleteFeatures: features.map((feature) => ({ objectId: feature.attributes.OBJECTID })),
  });
  throwFirstEditError(result.deleteFeatureResults);
}

/** Lists saved routes (one entry per route name) in name order. */
export async function fetchRouteSummaries(uamLyr: FeatureLayer): Promise<RouteSummary[]> {
  const results = await uamLyr.queryFeatures({
    where: '1=1',
    outFields: ['route_name', 'distance', 'point_seq'],
    orderByFields: ['route_name ASC', 'point_seq ASC'],
    returnGeometry: false,
  });
  const uniqueRoutes = new Set<string>();
  const routes: RouteSummary[] = [];
  for (const feature of results.features) {
    const routeName = feature.attributes.route_name;
    if (uniqueRoutes.has(routeName)) {
      continue;
    }
    uniqueRoutes.add(routeName);
    routes.push({ name: routeName, distance: feature.attributes.distance });
  }
  return routes;
}

/** Queries a route's point features in sequence order, projected to the map's spatial reference. */
export async function queryRouteFeatures(uamLyr: FeatureLayer, spatialReference: SpatialReference, routeName: string) {
  const results = await uamLyr.queryFeatures({
    where: routeNameWhere(routeName),
    returnZ: true,
    returnGeometry: true,
    outSpatialReference: spatialReference,
    outFields: ['*'],
    orderByFields: ['point_seq ASC'],
  });
  return results.features;
}

/** Builds the saved route and its protection graphics for the 2D map and 3D scene. */
export function buildRouteGraphics(features: Graphic[], spatialReference: SpatialReference) {
  if (features.length < 2) {
    throw new Error('The route has fewer than two waypoints.');
  }
  const {
    route_name,
    distance,
    departing_fac: depFac,
    arriving_fac: arrFac,
    display_color: displayColor,
  } = features[0].attributes;

  const route = new Polyline({
    hasZ: true,
    paths: [features.map(({ geometry }) => {
      if (geometry?.type !== 'point') {
        throw new Error('A saved route contains a waypoint without point geometry.');
      }
      return geometry.z == null ? [geometry.x, geometry.y] : [geometry.x, geometry.y, geometry.z];
    })],
    spatialReference,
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
      navReference: features.map((feature) => feature.attributes.nav_id),
      display_color: displayColor,
    },
    popupTemplate: {
      title: route_name,
      content: popupText,
      actions: [
        {
          type: 'button',
          title: 'Edit Route',
          id: 'edit-attributes',
          icon: 'pencil',
        },
        {
          type: 'button',
          title: 'Delete Route',
          id: 'delete-route',
          icon: 'trash',
        },
      ],
    },
    symbol: {
      type: 'simple-line',
      color: displayColor,
      width: '2px',
    },
  });

  return {
    routeGraphic,
    bufferGraphic: createRouteBuffer(routeGraphic),
    corridorGraphic: createRouteCorridor(route, routeGraphic.attributes),
  };
}

function createRouteBuffer(routeGraphic: Graphic) {
  const { geometry } = routeGraphic;
  if (!geometry) {
    throw new Error('Cannot buffer a route without geometry.');
  }
  const buffer = bufferExecute(geometry, protectionHalfWidthNm, { unit: 'nautical-miles' });
  if (!buffer) {
    throw new Error('Could not calculate the route protection buffer.');
  }

  return new Graphic({
    geometry: buffer,
    symbol: {
      type: 'simple-fill',
      color: routeProtectionColor,
      outline: {
        color: [0, 0, 0, 0.25],
        width: 1,
      },
    },
    attributes: routeGraphic.attributes,
  });
}

function createRouteCorridor(route: Polyline, attributes: Graphic['attributes']) {
  if (!route.paths.every((path) => path.every((vertex) => Number.isFinite(vertex[2])))) {
    return null;
  }

  return new Graphic({
    geometry: route,
    attributes,
    symbol: new LineSymbol3D({
      symbolLayers: [{
        type: 'path',
        profile: 'quad',
        // Keep the cross-section upright on climbs and descents.
        profileRotation: 'heading',
        anchor: 'center',
        width: 2 * protectionHalfWidthNm * 1852,
        height: 2 * protectionHalfHeightFt * 0.3048,
        join: 'round',
        cap: 'round',
        castShadows: false,
        material: { color: routeProtectionColor },
      }],
    }),
  });
}
