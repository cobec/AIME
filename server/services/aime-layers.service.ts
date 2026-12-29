/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

/** Read-only lookups against the AIME map layers, run as tools for the route assistant. */

export type LayerKey = 'airports' | 'fixes' | 'navaids' | 'aam_fixes' | 'vertiports' | 'obstacles';

interface LayerDefinition {
  title: string;
  url: string;
  /** Text fields searched by name or identifier. */
  searchFields: string[];
  outFields: string[];
}

export const aimeLayers: Record<LayerKey, LayerDefinition> = {
  airports: {
    title: 'Airports',
    url: 'https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/1',
    searchFields: ['ARPT_ID', 'ICAO_ID', 'ARPT_NAME', 'CITY'],
    outFields: ['ARPT_ID', 'ICAO_ID', 'ARPT_NAME', 'SITE_TYPE_CODE', 'CITY', 'STATE_CODE', 'ELEV'],
  },
  fixes: {
    title: 'Fixes',
    url: 'https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/3',
    searchFields: ['FIX_ID'],
    outFields: ['FIX_ID', 'FIX_USE_CODE', 'STATE_CODE'],
  },
  navaids: {
    title: 'NAVAIDS',
    url: 'https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_NASR/FeatureServer/2',
    searchFields: ['NAV_ID', 'NAME', 'CITY'],
    outFields: ['NAV_ID', 'NAV_TYPE', 'NAME', 'CITY', 'STATE_CODE', 'CHAN', 'FREQ'],
  },
  aam_fixes: {
    title: 'AAM Fixes',
    url: 'https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/UAM_FIX/FeatureServer/0',
    searchFields: ['fix_id'],
    outFields: ['fix_id'],
  },
  vertiports: {
    title: 'Vertiports',
    url: 'https://services3.arcgis.com/rKjecbIat1XHvd9J/arcgis/rest/services/Vertiport/FeatureServer/0',
    searchFields: ['Name'],
    outFields: ['Name'],
  },
  obstacles: {
    title: 'Obstacles',
    url: 'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Digital_Obstacle_File/FeatureServer/0',
    searchFields: ['OAS_Number'],
    outFields: ['OAS_Number', 'Type_Code', 'AGL', 'AMSL', 'Lighting', 'Marking', 'Verified', 'City', 'State'],
  },
};

export const layerKeys = Object.keys(aimeLayers) as LayerKey[];
export const pointOfInterestKeys = layerKeys.filter((key) => key !== 'obstacles');

export const MAX_SEARCH_RESULTS = 10;
export const MAX_NEARBY_RADIUS_NM = 25;
export const MAX_NEARBY_RESULTS = 20;
export const MAX_ROUTE_BUFFER_NM = 2;
/** Half the route protection width, matching protectionHalfWidthNm in src/services/route-protection-overlap.service.ts. */
export const DEFAULT_ROUTE_BUFFER_NM = 0.3;
export const MAX_OBSTACLE_RESULTS = 25;
const MAX_ROUTE_POINTS = 50;
const NM_PER_RADIAN = 3440.065;
const queryTimeoutMilliseconds = 15_000;

export class LayerToolInputError extends Error {}

export interface LayerFeature {
  layer: string;
  longitude: number;
  latitude: number;
  attributes: Record<string, unknown>;
  distance_nm?: number;
}

interface QueryResult {
  features: LayerFeature[];
  exceededTransferLimit: boolean;
}

export interface LayerQueryContext {
  token: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function round(value: number, digits: number) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** ArcGIS reports most failures, including a missing token, as HTTP 200 with an error object. */
function isTokenError(body: unknown) {
  return isRecord(body) && isRecord(body.error) && [498, 499, 403].includes(Number(body.error.code));
}

/**
 * Queries a feature layer. Public layers are queried anonymously first so the user's token is only
 * sent to a service that asks for it, as the ArcGIS JS API's IdentityManager does in the browser.
 */
async function queryLayer(key: LayerKey, params: Record<string, string>, context: LayerQueryContext): Promise<QueryResult> {
  const layer = aimeLayers[key];
  const send = context.fetch ?? fetch;
  const body = new URLSearchParams({
    f: 'json',
    outFields: layer.outFields.join(','),
    returnGeometry: 'true',
    outSR: '4326',
    ...params,
  });
  const post = async (token?: string) => {
    const signal = context.signal
      ? AbortSignal.any([context.signal, AbortSignal.timeout(queryTimeoutMilliseconds)])
      : AbortSignal.timeout(queryTimeoutMilliseconds);
    const response = await send(`${layer.url}/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(token ? { 'X-Esri-Authorization': `Bearer ${token}` } : {}),
      },
      body,
      signal,
    });
    if (!response.ok) throw new Error(`The ${layer.title} layer returned HTTP ${response.status}.`);
    return response.json() as Promise<unknown>;
  };

  let result = await post();
  if (isTokenError(result)) result = await post(context.token);
  if (!isRecord(result) || result.error || !Array.isArray(result.features)) {
    const message = isRecord(result) && isRecord(result.error) && typeof result.error.message === 'string'
      ? result.error.message : 'invalid response';
    throw new Error(`The ${layer.title} layer could not be searched (${message}).`);
  }

  const features: LayerFeature[] = [];
  for (const feature of result.features as unknown[]) {
    if (!isRecord(feature) || !isRecord(feature.geometry) || !isRecord(feature.attributes)) continue;
    const { x, y } = feature.geometry;
    if (typeof x !== 'number' || typeof y !== 'number') continue;
    const attributes: Record<string, unknown> = {};
    for (const field of layer.outFields) {
      const raw = feature.attributes[field];
      const value = typeof raw === 'string' ? raw.trim() : raw;
      if (value !== null && value !== undefined && value !== '') attributes[field] = value;
    }
    features.push({ layer: layer.title, longitude: round(x, 6), latitude: round(y, 6), attributes });
  }
  return { features, exceededTransferLimit: result.exceededTransferLimit === true };
}

async function countLayer(key: LayerKey, params: Record<string, string>, context: LayerQueryContext) {
  const send = context.fetch ?? fetch;
  const layer = aimeLayers[key];
  const body = new URLSearchParams({ f: 'json', returnCountOnly: 'true', ...params });
  const response = await send(`${layer.url}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: context.signal
      ? AbortSignal.any([context.signal, AbortSignal.timeout(queryTimeoutMilliseconds)])
      : AbortSignal.timeout(queryTimeoutMilliseconds),
  });
  const result: unknown = response.ok ? await response.json() : null;
  return isRecord(result) && typeof result.count === 'number' ? result.count : undefined;
}

function parseLayer(value: unknown, allowed: readonly LayerKey[]): LayerKey {
  if (typeof value !== 'string' || !allowed.includes(value as LayerKey)) {
    throw new LayerToolInputError(`layer must be one of: ${allowed.join(', ')}.`);
  }
  return value as LayerKey;
}

function parseLayers(value: unknown): LayerKey[] {
  if (value === undefined) return pointOfInterestKeys;
  if (!Array.isArray(value) || value.length === 0) {
    throw new LayerToolInputError(`layers must be a non-empty list of: ${pointOfInterestKeys.join(', ')}.`);
  }
  return [...new Set(value.map((layer) => parseLayer(layer, pointOfInterestKeys)))];
}

function parseNumber(value: unknown, name: string, min: number, max: number, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new LayerToolInputError(`${name} must be a number from ${min} to ${max}.`);
  }
  return value;
}

function parsePoint(value: unknown, name: string): [number, number] {
  if (!isRecord(value)) throw new LayerToolInputError(`${name} must have longitude and latitude.`);
  return [
    parseNumber(value.longitude, `${name}.longitude`, -180, 180),
    parseNumber(value.latitude, `${name}.latitude`, -85.05112878, 85.05112878),
  ];
}

/** Keeps only characters that appear in identifiers and place names, so the text is safe inside a SQL LIKE. */
function searchText(value: unknown) {
  const text = typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9 .-]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (text.length < 2 || text.length > 60) {
    throw new LayerToolInputError('text must be 2 to 60 letters, digits, spaces, periods, or hyphens.');
  }
  return text;
}

function distanceNm([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]) {
  const toRadians = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRadians;
  const dLon = (lon2 - lon1) * toRadians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRadians) * Math.cos(lat2 * toRadians) * Math.sin(dLon / 2) ** 2;
  return 2 * NM_PER_RADIAN * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distance from a point to the nearest route segment, using a local flat projection (fine at these short ranges). */
function distanceToPathNm(point: [number, number], path: [number, number][]) {
  const scale = Math.cos(point[1] * Math.PI / 180);
  const project = ([lon, lat]: [number, number]) => [(lon - point[0]) * scale * 60, (lat - point[1]) * 60];
  let best = Infinity;
  for (let index = 1; index < path.length; index++) {
    const [ax, ay] = project(path[index - 1]);
    const [bx, by] = project(path[index]);
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** Finds features whose identifier or name contains the text, exact identifier matches first. */
export async function findFeatures(input: unknown, context: LayerQueryContext) {
  const args = isRecord(input) ? input : {};
  const key = parseLayer(args.layer, layerKeys);
  const text = searchText(args.text);
  const fields = aimeLayers[key].searchFields;
  const where = fields.map((field) => `UPPER(${field}) LIKE '%${text}%'`).join(' OR ');
  const { features, exceededTransferLimit } = await queryLayer(key, {
    where,
    resultRecordCount: String(MAX_SEARCH_RESULTS * 5),
  }, context);
  const rank = (feature: LayerFeature) => {
    const values = fields.map((field) => String(feature.attributes[field] ?? '').toUpperCase());
    return values[0] === text ? 0 : values.includes(text) ? 1 : 2;
  };
  const matches = features.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_SEARCH_RESULTS);
  return {
    layer: aimeLayers[key].title,
    text,
    matches,
    more_matches: exceededTransferLimit || features.length > matches.length,
  };
}

/** Finds points of interest within a radius of a location, nearest first. */
export async function findNearby(input: unknown, context: LayerQueryContext) {
  const args = isRecord(input) ? input : {};
  const center = parsePoint(args, 'location');
  const radius = parseNumber(args.radius_nm, 'radius_nm', 0.1, MAX_NEARBY_RADIUS_NM, 5);
  const keys = parseLayers(args.layers);
  const geometry = { x: center[0], y: center[1], spatialReference: { wkid: 4326 } };
  const settled = await Promise.allSettled(keys.map((key) => queryLayer(key, {
    geometry: JSON.stringify(geometry),
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(radius),
    units: 'esriSRUnit_NauticalMile',
    where: '1=1',
    resultRecordCount: String(MAX_NEARBY_RESULTS),
  }, context)));
  const features: LayerFeature[] = [];
  const errors: string[] = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') features.push(...result.value.features);
    else errors.push(`${aimeLayers[keys[index]].title}: ${result.reason instanceof Error ? result.reason.message : 'failed'}`);
  });
  for (const feature of features) {
    feature.distance_nm = round(distanceNm(center, [feature.longitude, feature.latitude]), 2);
  }
  features.sort((a, b) => (a.distance_nm ?? 0) - (b.distance_nm ?? 0));
  return {
    radius_nm: radius,
    features: features.slice(0, MAX_NEARBY_RESULTS),
    more_features: features.length > MAX_NEARBY_RESULTS,
    ...(errors.length ? { unavailable_layers: errors } : {}),
  };
}

/** Lists Obstacles layer features within a buffer of a path, tallest (AMSL) first. */
export async function findObstaclesAlongRoute(input: unknown, context: LayerQueryContext) {
  const args = isRecord(input) ? input : {};
  const rawPoints = args.waypoints;
  if (!Array.isArray(rawPoints) || rawPoints.length < 2 || rawPoints.length > MAX_ROUTE_POINTS) {
    throw new LayerToolInputError(`waypoints must have 2 to ${MAX_ROUTE_POINTS} points.`);
  }
  const path = rawPoints.map((point, index) => parsePoint(point, `waypoints[${index}]`));
  const buffer = parseNumber(args.buffer_nm, 'buffer_nm', 0.05, MAX_ROUTE_BUFFER_NM, DEFAULT_ROUTE_BUFFER_NM);
  const minimumAgl = parseNumber(args.min_agl_ft, 'min_agl_ft', 0, 5000, 0);
  const spatial = {
    geometry: JSON.stringify({ paths: [path], spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryPolyline',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    distance: String(buffer),
    units: 'esriSRUnit_NauticalMile',
    where: minimumAgl > 0 ? `AGL >= ${minimumAgl}` : '1=1',
  };
  const [{ features }, total] = await Promise.all([
    queryLayer('obstacles', { ...spatial, orderByFields: 'AMSL DESC', resultRecordCount: String(MAX_OBSTACLE_RESULTS) }, context),
    countLayer('obstacles', spatial, context).catch(() => undefined),
  ]);
  for (const feature of features) {
    feature.distance_nm = round(distanceToPathNm([feature.longitude, feature.latitude], path), 2);
  }
  return {
    buffer_nm: buffer,
    min_agl_ft: minimumAgl,
    total_obstacles: total ?? features.length,
    obstacles: features,
    note: 'AGL and AMSL are in feet. Only features in the AIME Obstacles layer (FAA Digital Obstacle File) are included; it is not a complete clearance check.',
  };
}
