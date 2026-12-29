/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import type { CalciteIconName, Waypoint, WaypointField, WaypointRow, WaypointRowAction } from '../types/aime.types'

export const FEET_PER_METER = 3.281
/** New routes climb and descend vertically this far above their first and last waypoints. */
export const DEFAULT_VERTICAL_SEPARATION_FT = 50
export const verticalSeparationLimits = {
  min: 1,
  max: 1000,
  message: 'Climb/descent height must be from 1 to 1,000 feet.',
} as const
const ORIGIN_SHIFT = 20037508.342789244
const MAX_MERCATOR_LATITUDE = 85.05112878

/** Converts Web Mercator x/y meters to [longitude, latitude]. */
export function toLngLat(x: number, y: number): [number, number] {
  return [
    x / ORIGIN_SHIFT * 180,
    Math.atan(Math.exp(y / ORIGIN_SHIFT * Math.PI)) * 360 / Math.PI - 90,
  ]
}

/** Converts longitude/latitude to Web Mercator [x, y] meters. */
export function toXY(longitude: number, latitude: number): [number, number] {
  return [
    longitude * ORIGIN_SHIFT / 180,
    Math.log(Math.tan((90 + latitude) * Math.PI / 360)) * ORIGIN_SHIFT / Math.PI,
  ]
}

/** Validation limits for the numeric waypoint table columns. */
export const waypointFieldLimits = {
  lon: { min: -180, max: 180, message: 'Longitude must be between -180 and 180.' },
  lat: { min: -MAX_MERCATOR_LATITUDE, max: MAX_MERCATOR_LATITUDE, message: 'Latitude must be between -85.05 and 85.05.' },
  alt: { min: 0, max: Infinity, message: 'Altitude must be a number of feet, 0 or greater.' },
} as const

export const waypointRowActions: readonly { op: WaypointRowAction, text: string, icon: CalciteIconName }[] = [
  { op: 'insert', text: 'Insert waypoint after', icon: 'plus' },
  { op: 'up', text: 'Move up', icon: 'chevron-up' },
  { op: 'down', text: 'Move down', icon: 'chevron-down' },
  { op: 'delete', text: 'Delete waypoint', icon: 'trash' },
]

/** Formats a waypoint value the way the waypoint table displays it. */
export function waypointCellText(point: WaypointRow, field: WaypointField): string {
  if (field === 'ref') return point.ref ?? ''
  if (field === 'alt') return (point.z * FEET_PER_METER).toFixed(0)
  const [longitude, latitude] = toLngLat(point.x, point.y)
  return (field === 'lon' ? longitude : latitude).toFixed(6)
}

/** Whether a row action is unavailable for the row at index. */
export function isRowActionDisabled(op: WaypointRowAction, index: number, count: number): boolean {
  return (op === 'up' && index === 0)
    || (op === 'down' && index === count - 1)
    || (op === 'delete' && count <= 2)
}

/** Applies a waypoint table row action in place. Returns false when nothing changed. */
export function applyRowAction(points: Waypoint[], index: number, op: WaypointRowAction): boolean {
  if (op === 'insert') {
    points.splice(index + 1, 0, insertedPoint(points, index))
  } else if (op === 'up' && index > 0) {
    [points[index - 1], points[index]] = [points[index], points[index - 1]]
  } else if (op === 'down' && index < points.length - 1) {
    [points[index], points[index + 1]] = [points[index + 1], points[index]]
  } else if (op === 'delete' && points.length > 2) {
    points.splice(index, 1)
  } else {
    return false
  }
  return true
}

/** The midpoint between a waypoint and the next one (or an extension past the last one). */
export function insertedPoint(points: Waypoint[], index: number): Waypoint {
  const current = points[index]
  const next = points[index + 1] ?? (index > 0
    ? extend(current, points[index - 1])
    : { x: current.x + 1000, y: current.y, z: current.z })
  return {
    x: (current.x + next.x) / 2,
    y: (current.y + next.y) / 2,
    z: (current.z + next.z) / 2,
    ref: '',
  }
}

export function extend(point: Waypoint, previous: Waypoint) {
  return { x: 2 * point.x - previous.x, y: 2 * point.y - previous.y, z: point.z }
}

export function samePosition(point: Waypoint, [x, y]: number[]) {
  return Math.abs(point.x - x) < 1e-6 && Math.abs(point.y - y) < 1e-6
}

export function positionKey({ x, y }: Pick<Waypoint, 'x' | 'y'>) {
  return `${x.toFixed(3)},${y.toFixed(3)}`
}

export function invalidCellKey(index: number, field: WaypointField) {
  return `${index}:${field}`
}
