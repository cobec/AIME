import Graphic from '@arcgis/core/Graphic.js';
import Mesh from '@arcgis/core/geometry/Mesh.js';
import type Polyline from '@arcgis/core/geometry/Polyline.js';
import { intersectionExecute } from '@arcgis/core/geometry/operators/intersectionOperator.js';
import { xyToLngLat } from '@arcgis/core/geometry/support/webMercatorUtils.js';

export const protectionHalfWidthNm = 0.3;
export const protectionHalfHeightFt = 500;
const halfWidthMeters = protectionHalfWidthNm * 1852;
const halfHeightMeters = protectionHalfHeightFt * 0.3048;
const overlapColor = [232, 46, 63];

type XY = [number, number];
type Altitude = (point: XY) => number;

function cross([ax, ay]: XY, [bx, by]: XY, [x, y]: XY) {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function clip(polygon: XY[], signedDistance: (point: XY) => number): XY[] {
  return polygon.flatMap((end, i) => {
    const start = polygon[(i + polygon.length - 1) % polygon.length];
    const a = signedDistance(start);
    const b = signedDistance(end);
    const result: XY[] = [];
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const t = a / (a - b);
      result.push([start[0] + t * (end[0] - start[0]), start[1] + t * (end[1] - start[1])]);
    }
    if (b >= 0) {
      result.push(end);
    }
    return result;
  });
}

function split(polygon: XY[], difference: Altitude): [XY[], XY[]] {
  if (polygon.every((point) => difference(point) >= 0)) return [polygon, []];
  if (polygon.every((point) => difference(point) <= 0)) return [[], polygon];
  return [clip(polygon, difference), clip(polygon, (point) => -difference(point))];
}

function corridorPieces(route: Polyline) {
  const pieces: { footprint: XY[]; bottom: Altitude; top: Altitude }[] = [];
  function widthAt(x: number, y: number) {
    const [, latitude] = xyToLngLat(x, y);
    return halfWidthMeters / Math.cos(latitude * Math.PI / 180);
  }

  for (const path of route.paths) {
    for (const [i, [x, y, z]] of path.entries()) {
      // Round joins and caps use the waypoint altitude; straight legs interpolate altitude.
      const radius = widthAt(x, y);
      const next = path[i + 1];
      const verticalEnd = next && next[0] === x && next[1] === y ? next[2] : z;
      pieces.push({
        footprint: Array.from({ length: 32 }, (_, j): XY => {
          const angle = j * Math.PI / 16;
          return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
        }),
        bottom: () => Math.min(z, verticalEnd) - halfHeightMeters,
        top: () => Math.max(z, verticalEnd) + halfHeightMeters,
      });

      if (!next) continue;
      const [nx, ny, nz] = next;
      const dx = nx - x;
      const dy = ny - y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const rightX = dy / length;
      const rightY = -dx / length;
      const nextRadius = widthAt(nx, ny);
      const altitude: Altitude = ([px, py]) => z + (nz - z) * (((px - x) * dx + (py - y) * dy) / length ** 2);
      pieces.push({
        footprint: [
          [x + radius * rightX, y + radius * rightY],
          [nx + nextRadius * rightX, ny + nextRadius * rightY],
          [nx - nextRadius * rightX, ny - nextRadius * rightY],
          [x - radius * rightX, y - radius * rightY],
        ],
        bottom: (point) => altitude(point) - halfHeightMeters,
        top: (point) => altitude(point) + halfHeightMeters,
      });
    }
  }
  return pieces.map((piece) => {
    const xs = piece.footprint.map(([x]) => x);
    const ys = piece.footprint.map(([, y]) => y);
    return { ...piece, xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) };
  });
}

function intersectCorridors(first: Polyline, second: Polyline) {
  if (!first.spatialReference.isWebMercator || !second.spatialReference.isWebMercator) {
    throw new Error('3D route protection overlap requires Web Mercator routes.');
  }
  const position: number[] = [];
  const faces: number[] = [];
  function addVolume(polygon: XY[], bottom: Altitude, ceiling: Altitude) {
    const height: Altitude = (point) => ceiling(point) - bottom(point);
    if (!polygon.some((point) => height(point) > 1e-6)) return;
    const footprint = clip(polygon, height);
    const n = footprint.length;
    if (n < 3) return;
    const doubleArea = footprint.reduce((sum, point, i) => sum + cross(footprint[0], point, footprint[(i + 1) % n]), 0);
    if (doubleArea <= 1e-6) return;

    const base = position.length / 3;
    const top = base + n;
    footprint.forEach((point) => position.push(...point, bottom(point)));
    footprint.forEach((point) => position.push(...point, ceiling(point)));
    for (let i = 1; i < n - 1; i++) {
      faces.push(base, base + i + 1, base + i, top, top + i, top + i + 1);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push(base + i, base + j, top + j, base + i, top + j, top + i);
    }
  }

  const secondPieces = corridorPieces(second);
  for (const a of corridorPieces(first)) {
    for (const b of secondPieces) {
      if (a.xmin >= b.xmax || b.xmin >= a.xmax || a.ymin >= b.ymax || b.ymin >= a.ymax) continue;
      const footprint = b.footprint.reduce(
        (polygon, point, i) => clip(polygon, (p) => cross(point, b.footprint[(i + 1) % b.footprint.length], p)),
        a.footprint,
      );
      if (footprint.length < 3) continue;

      // Split wherever the higher floor or lower ceiling changes, keeping each face planar.
      const [floorA, floorB] = split(footprint, (point) => a.bottom(point) - b.bottom(point));
      for (const [region, bottom] of [[floorA, a.bottom], [floorB, b.bottom]] as const) {
        const [ceilingA, ceilingB] = split(region, (point) => b.top(point) - a.top(point));
        addVolume(ceilingA, bottom, a.top);
        addVolume(ceilingB, bottom, b.top);
      }
    }
  }
  if (faces.length === 0) return null;

  return new Mesh({
    spatialReference: first.spatialReference,
    vertexSpace: { type: 'georeferenced' },
    vertexAttributes: { position: new Float64Array(position) },
    components: [{ faces: new Uint32Array(faces), shading: 'flat' }],
  });
}

export function buildBufferOverlap(first: Graphic, second: Graphic) {
  if (!first.geometry || !second.geometry) {
    throw new Error('Cannot compare route protection buffers without geometry.');
  }
  const geometry = intersectionExecute(first.geometry, second.geometry);
  if (geometry?.type !== 'polygon') return null;
  return new Graphic({
    geometry,
    attributes: { collisionRoutes: [first.attributes.route_name, second.attributes.route_name] },
    symbol: { type: 'simple-fill', color: [...overlapColor, 0.68], outline: { color: overlapColor, width: 1 } },
  });
}

export function buildCorridorOverlap(first: Graphic, second: Graphic) {
  if (first.geometry?.type !== 'polyline' || second.geometry?.type !== 'polyline') {
    throw new Error('Cannot compare route protection corridors without route polylines.');
  }
  const geometry = intersectCorridors(first.geometry, second.geometry);
  if (!geometry) return null;
  return new Graphic({
    geometry,
    attributes: { collisionRoutes: [first.attributes.route_name, second.attributes.route_name] },
    symbol: {
      type: 'mesh-3d',
      symbolLayers: [{ type: 'fill', material: { color: overlapColor }, castShadows: false }],
    },
  });
}
