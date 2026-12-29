/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import type Point from '@arcgis/core/geometry/Point.js';
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type { QueryProperties } from '@arcgis/core/rest/support/Query.js';
import type { AimeLayers } from './map-layers.service';

/** Layers searched for a waypoint reference ID, in priority order, with the ID field of each. */
export function referenceSources(layers: AimeLayers): [FeatureLayer, string][] {
  return [
    [layers.fixesLyr, 'FIX_ID'],
    [layers.navaidsLyr, 'NAV_ID'],
    [layers.airportsLyr, 'ARPT_ID'],
    [layers.vertiportsLyr, 'Name'],
    [layers.uamFixes, 'fix_id'],
  ];
}

/** Returns the ID of the first fix, NAVAID, airport, vertiport, or AAM fix within 50 ft of the point. */
export async function findReferenceId(sources: [FeatureLayer, string][], geometry: Point): Promise<string> {
  const query: QueryProperties = {
    geometry,
    distance: 50,
    units: 'feet',
    spatialRelationship: 'intersects',
    returnGeometry: false,
  };
  const results = await Promise.allSettled(
    sources.map(([layer, field]) => layer.queryFeatures({ ...query, outFields: [field] })),
  );
  for (const [index, result] of results.entries()) {
    const [layer, field] = sources[index];
    if (result.status === 'rejected') {
      console.warn(`Could not search ${layer.title} for a waypoint reference:`, result.reason);
    } else if (result.value.features.length) {
      return result.value.features[0].attributes[field] ?? '';
    }
  }
  return '';
}
