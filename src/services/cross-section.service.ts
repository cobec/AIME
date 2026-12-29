/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';
import type { QueryProperties } from '@arcgis/core/rest/support/Query.js';

async function querySWIM(swimTraffic: FeatureLayer, query: QueryProperties) {
  const results = await swimTraffic.queryFeatures(query);
  console.log(results);
  const intersectingFlights = results.features.map((feature) => ({
    attributes: {
      aircraft_id: feature.attributes.aircraft_id,
      callsign: '',
      aircraft_model: feature.attributes.aircraft_model,
      airline: feature.attributes.airline,
      departure_apt: feature.attributes.departure_point_airport,
      arrival_apt: feature.attributes.arrival_point_airport,
      data_source: 'SWIM',
    },
  }));
  return intersectingFlights;
}

async function queryADSB(adsbTracks: FeatureLayer, query: QueryProperties) {
  const results = await adsbTracks.queryFeatures(query);
  return results.features.map((feature) => ({
    attributes: {
      aircraft_id: feature.attributes.hex.toUpperCase(),
      callsign: feature.attributes.START_flight,
      aircraft_model: feature.attributes.START_t,
      airline: '',
      departure_apt: '',
      arrival_apt: '',
      data_source: feature.attributes.START_type.toUpperCase(),
    },
  }));
}

/**
 * Finds the SWIM and ADS-B flights that intersect the cross-section window, downloads them
 * as intersecting_flights.xlsx, and resolves with the number of flights exported.
 */
export async function exportIntersectingFlights(
  { swimTraffic, adsbTracks }: { swimTraffic: FeatureLayer, adsbTracks: FeatureLayer },
  windowGeometry: QueryProperties['geometry'],
) {
  if (!windowGeometry) {
    throw new Error('The cross-section sketch has no geometry.');
  }
  const query: QueryProperties = {
    geometry: windowGeometry,
    spatialRelationship: 'intersects',
    outFields: ['*'],
    returnGeometry: false,
  };

  const swimIntersect = await querySWIM(swimTraffic, query);
  const adsbIntersect = await queryADSB(adsbTracks, query);
  console.log('SWIM:', swimIntersect);
  console.log('ADSB:', adsbIntersect);

  const intersectingFlights = [...swimIntersect, ...adsbIntersect];

  console.log(intersectingFlights);

  const worksheetData = intersectingFlights.map((flight) => ({
    ...flight.attributes,
  }));

  const worksheet = XLSX.utils.json_to_sheet(worksheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Intersecting Flight');

  XLSX.writeFile(workbook, 'intersecting_flights.xlsx');
  return intersectingFlights.length;
}
