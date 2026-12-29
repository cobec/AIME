import assert from 'node:assert/strict';
import test from 'node:test';
import Graphic from '@arcgis/core/Graphic.js';
import Multipoint from '@arcgis/core/geometry/Multipoint.js';
import Point from '@arcgis/core/geometry/Point.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import { buildRouteProfile, MAX_PROFILE_OBSTACLES } from '../src/services/route-profile.service.ts';
import { protectionHalfWidthNm } from '../src/services/route-protection-overlap.service.ts';
import { FEET_PER_METER } from '../src/utils/waypoints.ts';

const spatialReference = { wkid: 3857 };
const groundMeters = 100;
const halfWidthMeters = protectionHalfWidthNm * 1852;
const signal = new AbortController().signal;

// 10 km east along the equator at 300 m MSL (~984 ft), with a vertical climb at the start.
function route(altitude = 300) {
  return new Polyline({
    hasZ: true,
    spatialReference,
    paths: [[[0, 0, groundMeters], [0, 0, altitude], [10_000, 0, altitude]]],
  });
}

const ground = {
  async queryElevation(geometry) {
    return { geometry: new Multipoint({ points: geometry.points.map(([x, y]) => [x, y, groundMeters]), spatialReference }) };
  },
};

/** A fake Obstacles layer serving [id, x, y, AMSL, AGL] rows, or failing with `error`. */
function obstacleLayer(obstacles, { error, pageSize = 2000 } = {}) {
  const queries = [];
  return {
    queries,
    objectIdField: 'OBJECTID',
    async queryFeatures(query) {
      queries.push(query);
      if (error) throw error;
      const page = obstacles.slice(query.start, query.start + pageSize);
      return {
        exceededTransferLimit: query.start + page.length < obstacles.length,
        features: page.map(([id, x, y, amsl, agl]) => new Graphic({
          geometry: new Point({ x, y, spatialReference }),
          attributes: { OBJECTID: id, AMSL: amsl, AGL: agl, Type_Code: 'TOWER  ', OAS_Number: `OAS-${id}` },
        })),
      };
    },
  };
}

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${actual} to be near ${expected}`);
}

test('places obstacles along the route and flags those reaching the protection corridor', async () => {
  const routeFt = 300 * FEET_PER_METER;
  const layer = obstacleLayer([
    [1, 5_000, 200, routeFt - 600, 300], // below the corridor floor
    [2, 7_500, -300, routeFt - 400, 300], // inside the corridor
    [3, 6_000, halfWidthMeters + 10, routeFt + 1000, 300], // within the widened query area but outside the buffer
  ]);

  const profile = await buildRouteProfile(route(), ground, layer, signal);

  near(profile.lengthNm, 10_000 / 1852, 0.01);
  assert.equal(profile.samples[0].routeFt, groundMeters * FEET_PER_METER);
  assert.ok(profile.samples.every((sample) => sample.groundFt === groundMeters * FEET_PER_METER));
  assert.equal(profile.obstacleError, '');

  assert.deepEqual(profile.obstacles.map((obstacle) => obstacle.id), [1, 2]);
  const [low, high] = profile.obstacles;
  near(low.distanceNm, 5_000 / 1852, 0.01);
  near(low.offsetNm, 200 / 1852, 0.01);
  assert.equal(low.type, 'TOWER');
  assert.equal(low.conflict, false);
  near(high.distanceNm, 7_500 / 1852, 0.01);
  assert.equal(high.conflict, true);

  const [query] = layer.queries;
  assert.equal(query.orderByFields, undefined);
  assert.ok(query.geometry.extent.ymax >= halfWidthMeters);
});

test('reuses the obstacle query when only the altitudes change', async () => {
  const layer = obstacleLayer([[1, 5_000, 0, 1200, 300]]);

  const high = await buildRouteProfile(route(600), ground, layer, signal);
  const low = await buildRouteProfile(route(300), ground, layer, signal);

  assert.equal(layer.queries.length, 1);
  assert.equal(high.obstacles[0].conflict, false);
  assert.equal(low.obstacles[0].conflict, true);
});

test('still returns the ground and flight plan when the obstacle service is throttled', async () => {
  const error = new Error('API calls quota exceeded (6324 request units)! maximum allowed request units (6000) per Minute. Retry after 45 sec.');
  const layer = obstacleLayer([], { error });
  const original = console.error;
  console.error = () => {};
  try {
    const profile = await buildRouteProfile(route(450), ground, layer, signal);
    assert.ok(profile.samples.length > 0);
    assert.deepEqual(profile.obstacles, []);
    assert.match(profile.obstacleError, /quota exceeded/);
    assert.equal(profile.obstacleRetryMs, 45_000);

    // Failures aren't cached, so the retry queries again.
    await buildRouteProfile(route(450), ground, layer, signal);
    assert.equal(layer.queries.length, 2);
  } finally {
    console.error = original;
  }
});

test('pages through the query and keeps the tallest obstacles past the chart limit', async () => {
  const rows = Array.from({ length: MAX_PROFILE_OBSTACLES + 5 }, (_, i) => [i + 1, 2_000 + i, 0, i, 10]);
  const layer = obstacleLayer(rows, { pageSize: 1000 });

  const profile = await buildRouteProfile(route(320), ground, layer, signal);

  assert.equal(layer.queries.length, 3);
  assert.deepEqual(layer.queries.map((query) => query.start), [0, 1000, 2000]);
  assert.equal(profile.obstacles.length, MAX_PROFILE_OBSTACLES);
  assert.equal(profile.obstacleLimitReached, true);
  assert.equal(Math.min(...profile.obstacles.map((obstacle) => obstacle.amslFt)), 5);
});
