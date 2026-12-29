/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import type Ground from '@arcgis/core/Ground.js';
import Multipoint from '@arcgis/core/geometry/Multipoint.js';
import type Polyline from '@arcgis/core/geometry/Polyline.js';
import { bufferExecute } from '@arcgis/core/geometry/operators/bufferOperator.js';
import { execute as generalizeExecute } from '@arcgis/core/geometry/operators/generalizeOperator.js';
import { execute as intersectsExecute } from '@arcgis/core/geometry/operators/intersectsOperator.js';
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import { errorMessage } from '../utils/error-message.ts';
import { FEET_PER_METER, toLngLat } from '../utils/waypoints.ts';
import { protectionHalfHeightFt, protectionHalfWidthNm } from './route-protection-overlap.service.ts';

/** Evenly spaced ground samples along the route, in addition to its vertices. */
const SAMPLE_COUNT = 200;
/** The most obstacles charted; the tallest are kept when a corridor has more. */
export const MAX_PROFILE_OBSTACLES = 2000;
/** The Obstacles layer's maxRecordCount. */
const PAGE_SIZE = 2000;
/** Stop paging after this many features to bound the service's request units. */
const MAX_QUERIED_OBSTACLES = 10_000;
/** How far the simplified query polygon may stray from the buffer, and how much it's widened to compensate. */
const QUERY_MARGIN_METERS = 20;
const OBSTACLE_CACHE_SIZE = 20;
const DEFAULT_RETRY_SECONDS = 60;
const EARTH_RADIUS_NM = 3440.065;

export interface ProfileSample {
  distanceNm: number;
  /** Web Mercator meters, for marking the sample on the map. */
  x: number;
  y: number;
  groundFt: number | null;
  routeFt: number | null;
}

export interface ProfileObstacle {
  id: number;
  distanceNm: number;
  /** Distance from the route centerline. */
  offsetNm: number;
  x: number;
  y: number;
  amslFt: number;
  aglFt: number | null;
  type: string;
  oasNumber: string;
  /** The obstacle reaches the route protection corridor (within protectionHalfHeightFt below the flight plan). */
  conflict: boolean;
}

export interface RouteProfile {
  lengthNm: number;
  samples: ProfileSample[];
  obstacles: ProfileObstacle[];
  /** Some obstacles inside the buffer were left out (see MAX_PROFILE_OBSTACLES and MAX_QUERIED_OBSTACLES). */
  obstacleLimitReached: boolean;
  /** Why obstacles couldn't be loaded, or '' if they were. */
  obstacleError: string;
  /** Set when the obstacle service is throttling requests: how long to wait before trying again. */
  obstacleRetryMs: number | null;
}

interface Vertex {
  x: number;
  y: number;
  z: number | null;
  distanceNm: number;
}

function toRadians(degrees: number) {
  return degrees * Math.PI / 180;
}

/** Great-circle distance between two Web Mercator points. */
function distanceNm(ax: number, ay: number, bx: number, by: number) {
  const [lon1, lat1] = toLngLat(ax, ay);
  const [lon2, lat2] = toLngLat(bx, by);
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function toFeet(meters: number | null | undefined) {
  return meters == null || !Number.isFinite(meters) ? null : meters * FEET_PER_METER;
}

function routeVertices(route: Polyline): Vertex[] {
  const path = route.paths[0] ?? [];
  const vertices: Vertex[] = [];
  for (const [x, y, z] of path) {
    const previous = vertices.at(-1);
    vertices.push({
      x,
      y,
      z: Number.isFinite(z) ? z : null,
      distanceNm: previous ? previous.distanceNm + distanceNm(previous.x, previous.y, x, y) : 0,
    });
  }
  return vertices;
}

function interpolate(a: number | null, b: number | null, t: number) {
  return a == null || b == null ? null : a + (b - a) * t;
}

/** The vertices plus evenly spaced points along each segment. */
function samplePoints(vertices: Vertex[], lengthNm: number) {
  const step = lengthNm / SAMPLE_COUNT;
  const samples: Omit<ProfileSample, 'groundFt'>[] = [];
  vertices.forEach((start, index) => {
    samples.push({ distanceNm: start.distanceNm, x: start.x, y: start.y, routeFt: toFeet(start.z) });
    const end = vertices[index + 1];
    const segmentNm = end ? end.distanceNm - start.distanceNm : 0;
    if (!end || step <= 0 || segmentNm <= step) return;
    const count = Math.floor(segmentNm / step);
    for (let i = 1; i < count; i++) {
      const t = i * step / segmentNm;
      samples.push({
        distanceNm: start.distanceNm + i * step,
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        routeFt: toFeet(interpolate(start.z, end.z, t)),
      });
    }
  });
  return samples;
}

/** Where a point falls along the route: the nearest point on the centerline (Web Mercator plane). */
function locateOnRoute(vertices: Vertex[], x: number, y: number) {
  let best = { distanceSq: Infinity, along: 0, px: vertices[0].x, py: vertices[0].y, z: vertices[0].z };
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSq));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const distanceSq = (x - px) ** 2 + (y - py) ** 2;
    if (distanceSq < best.distanceSq) {
      best = {
        distanceSq,
        along: a.distanceNm + (b.distanceNm - a.distanceNm) * t,
        px,
        py,
        z: interpolate(a.z, b.z, t),
      };
    }
  }
  return { distanceNm: best.along, offsetNm: distanceNm(x, y, best.px, best.py), routeFt: toFeet(best.z) };
}

interface CachedObstacle {
  id: number;
  x: number;
  y: number;
  amslFt: number;
  aglFt: number | null;
  type: string;
  oasNumber: string;
}

interface ObstacleQueryResult {
  obstacles: CachedObstacle[];
  limitReached: boolean;
}

/** Recent obstacle queries per layer, keyed by the route's horizontal path (altitudes don't change the result). */
const obstacleCache = new WeakMap<FeatureLayer, Map<string, Promise<ObstacleQueryResult>>>();

function pathKey(route: Polyline) {
  const vertices = (route.paths[0] ?? []).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`);
  return `${route.spatialReference?.wkid ?? ''}|${vertices.join(';')}`;
}

/** How long to wait before retrying when the obstacle service is throttling requests, or null for other errors. */
export function throttleRetryMs(error: unknown) {
  const message = errorMessage(error);
  const details = error && typeof error === 'object' && 'details' in error ? error.details : undefined;
  const status = details && typeof details === 'object' && 'httpStatus' in details ? details.httpStatus : undefined;
  if (status !== 429 && !/quota exceeded|too many requests|rate limit/i.test(message)) return null;
  const seconds = Number(/retry after (\d+)/i.exec(message)?.[1] ?? DEFAULT_RETRY_SECONDS);
  return seconds * 1000;
}

async function fetchObstacles(route: Polyline, layer: FeatureLayer): Promise<ObstacleQueryResult> {
  // The exact area matches the route protection buffer drawn on the map (routes.service createRouteBuffer).
  const exactArea = bufferExecute(route, protectionHalfWidthNm, { unit: 'nautical-miles' });
  // The service gets a simpler, slightly larger polygon, which is cheaper to query and can't cut off the exact area.
  const widened = bufferExecute(route, protectionHalfWidthNm + QUERY_MARGIN_METERS / 1852, { unit: 'nautical-miles' });
  const queryArea = widened && generalizeExecute(widened, QUERY_MARGIN_METERS, { unit: 'meters' });
  if (!exactArea || !queryArea) {
    throw new Error('Could not calculate the route protection buffer.');
  }

  const idField = layer.objectIdField || 'OBJECTID';
  const obstacles: CachedObstacle[] = [];
  let fetched = 0;
  let more = true;
  // No server-side sort: ordering the whole layer is the most expensive part of the query.
  while (more && fetched < MAX_QUERIED_OBSTACLES) {
    const result = await layer.queryFeatures({
      geometry: queryArea,
      spatialRelationship: 'intersects',
      outFields: [idField, 'AMSL', 'AGL', 'Type_Code', 'OAS_Number'],
      returnGeometry: true,
      outSpatialReference: route.spatialReference,
      start: fetched,
      num: PAGE_SIZE,
    });
    fetched += result.features.length;
    more = !!result.exceededTransferLimit && result.features.length > 0;
    for (const { attributes, geometry } of result.features) {
      if (geometry?.type !== 'point' || typeof attributes.AMSL !== 'number' || !intersectsExecute(exactArea, geometry)) continue;
      obstacles.push({
        id: attributes[idField],
        x: geometry.x,
        y: geometry.y,
        amslFt: attributes.AMSL,
        aglFt: typeof attributes.AGL === 'number' ? attributes.AGL : null,
        type: String(attributes.Type_Code ?? '').trim(),
        oasNumber: String(attributes.OAS_Number ?? '').trim(),
      });
    }
  }

  const limitReached = more || obstacles.length > MAX_PROFILE_OBSTACLES;
  if (obstacles.length > MAX_PROFILE_OBSTACLES) {
    obstacles.sort((a, b) => b.amslFt - a.amslFt).length = MAX_PROFILE_OBSTACLES;
  }
  return { obstacles, limitReached };
}

/** Queries the obstacles inside a route's protection buffer, reusing a recent result for the same path. */
function queryObstacles(route: Polyline, layer: FeatureLayer) {
  let cache = obstacleCache.get(layer);
  if (!cache) {
    cache = new Map();
    obstacleCache.set(layer, cache);
  }
  const key = pathKey(route);
  let request = cache.get(key);
  if (request) {
    // Refresh the entry's position so the least recently used path is evicted first.
    cache.delete(key);
  } else {
    // Not cancelled when the route changes: a finished query is cached for the next time the path is shown.
    request = fetchObstacles(route, layer);
    request.catch(() => cache.delete(key));
  }
  cache.set(key, request);
  if (cache.size > OBSTACLE_CACHE_SIZE) {
    cache.delete(cache.keys().next().value!);
  }
  return request;
}

function placeObstacles(vertices: Vertex[], obstacles: CachedObstacle[]): ProfileObstacle[] {
  return obstacles.map((obstacle) => {
    const placement = locateOnRoute(vertices, obstacle.x, obstacle.y);
    return {
      ...obstacle,
      distanceNm: placement.distanceNm,
      offsetNm: placement.offsetNm,
      conflict: placement.routeFt != null && obstacle.amslFt >= placement.routeFt - protectionHalfHeightFt,
    };
  }).sort((a, b) => a.distanceNm - b.distanceNm);
}

/**
 * Samples the ground and flight plan along a route and places the obstacles inside its protection buffer.
 * The profile is still returned if the obstacle query fails; `obstacleError` explains why they're missing.
 */
export async function buildRouteProfile(route: Polyline, ground: Ground, obstaclesLayer: FeatureLayer, signal: AbortSignal): Promise<RouteProfile> {
  const vertices = routeVertices(route);
  if (vertices.length < 2) {
    throw new Error('The route needs at least two waypoints for an elevation profile.');
  }
  const lengthNm = vertices.at(-1)!.distanceNm;
  const points = samplePoints(vertices, lengthNm);

  const [elevation, obstacles] = await Promise.all([
    ground.queryElevation(new Multipoint({
      points: points.map(({ x, y }) => [x, y]),
      spatialReference: route.spatialReference,
    }), { signal }),
    queryObstacles(route, obstaclesLayer).then(
      (result) => ({ ...result, error: '', retryMs: null }),
      (error) => {
        console.error('Could not query obstacles for the elevation profile:', error);
        return { obstacles: [], limitReached: false, error: errorMessage(error), retryMs: throttleRetryMs(error) };
      },
    ),
  ]);
  const groundPoints = elevation.geometry.type === 'multipoint' ? elevation.geometry.points : [];

  return {
    lengthNm,
    samples: points.map((point, index) => ({ ...point, groundFt: toFeet(groundPoints[index]?.[2]) })),
    obstacles: placeObstacles(vertices, obstacles.obstacles),
    obstacleLimitReached: obstacles.limitReached,
    obstacleError: obstacles.error,
    obstacleRetryMs: obstacles.retryMs,
  };
}