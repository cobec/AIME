import assert from 'node:assert/strict';
import test from 'node:test';
import Graphic from '@arcgis/core/Graphic.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import { bufferExecute } from '@arcgis/core/geometry/operators/bufferOperator.js';
import {
  buildBufferOverlap,
  buildCorridorOverlap,
  protectionHalfWidthNm,
} from '../src/services/route-protection-overlap.service.ts';

function route(name, path) {
  return new Graphic({
    geometry: new Polyline({ paths: [path], hasZ: true, spatialReference: { wkid: 3857 } }),
    attributes: { route_name: name },
  });
}

function buffer({ geometry, attributes }) {
  return new Graphic({
    geometry: bufferExecute(geometry, protectionHalfWidthNm, { unit: 'nautical-miles' }),
    attributes,
  });
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.01, `Expected ${actual} to be near ${expected}`);
}

const eastWest = route('East-west', [[-3000, 0, 500], [3000, 0, 500]]);
const northSouth = (z) => route('North-south', [[0, -3000, z], [0, 3000, z]]);

test('2D highlights only the common buffer footprint, regardless of altitude', () => {
  const overlap = buildBufferOverlap(buffer(eastWest), buffer(northSouth(1500)));
  assert.deepEqual(overlap.attributes.collisionRoutes, ['East-west', 'North-south']);
  const { xmin, xmax, ymin, ymax } = overlap.geometry.extent;
  near(xmin, -555.6);
  near(xmax, 555.6);
  near(ymin, -555.6);
  near(ymax, 555.6);
  const distant = route('Distant', [[-3000, 1500, 500], [3000, 1500, 500]]);
  assert.equal(buildBufferOverlap(buffer(eastWest), buffer(distant)), null);
});

test('3D highlights only the shared altitude band and excludes touching or separated corridors', () => {
  const overlap = buildCorridorOverlap(eastWest, northSouth(700));
  const { xmin, xmax, ymin, ymax, zmin, zmax } = overlap.geometry.extent;
  near(xmin, -555.6);
  near(xmax, 555.6);
  near(ymin, -555.6);
  near(ymax, 555.6);
  near(zmin, 547.6);
  near(zmax, 652.4);
  assert.equal(buildCorridorOverlap(eastWest, northSouth(804.8)), null);
  assert.equal(buildCorridorOverlap(eastWest, northSouth(805)), null);
});

test('3D clips a sloped corridor between waypoints, not just at the centerline crossing', () => {
  const climb = route('Climb', [[0, -3000, 500], [0, 3000, 1120]]);
  const overlap = buildCorridorOverlap(eastWest, climb);
  near(overlap.geometry.extent.ymin, -555.6);
  near(overlap.geometry.extent.ymax, -50.32);
});

test('3D includes overlaps partway through a vertical leg', () => {
  const climb = route('Vertical climb', [[0, 0, 0], [0, 0, 1000]]);
  const overlap = buildCorridorOverlap(eastWest, climb);
  near(overlap.geometry.extent.zmin, 347.6);
  near(overlap.geometry.extent.zmax, 652.4);
});
