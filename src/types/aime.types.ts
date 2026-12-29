/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

/** A Calcite icon name (Calcite doesn't export its icon name type publicly). */
export type CalciteIconName = NonNullable<HTMLElementTagNameMap['calcite-action']['icon']>

/** View types hosted by the map page: the 2D map and the 3D scene. */
export type ViewType = '2d' | '3d'

/**
 * Route workflow modes:
 * - `none`  - no route is active and the details panel is hidden
 * - `view`  - an existing route is selected and shown read-only
 * - `draw`  - a new route line is being sketched on the map
 * - `draft` - the new line is complete but unsaved; it can be reshaped and saved
 * - `edit`  - an existing route is being reshaped and its attributes edited
 */
export type RouteMode = 'none' | 'view' | 'draw' | 'draft' | 'edit'

/** A route waypoint. x/y are Web Mercator meters; z is meters. */
export interface Waypoint {
  x: number
  y: number
  z: number
  ref: string
  ready?: Promise<unknown>
}

/** An immutable copy of a waypoint for rendering. */
export interface WaypointRow {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly ref: string
}

export type WaypointField = 'lon' | 'lat' | 'alt' | 'ref'

export type WaypointRowAction = 'insert' | 'up' | 'down' | 'delete'

/** Text the user typed into a waypoint cell that failed validation. */
export interface InvalidCell {
  text: string
  message: string
}

/** One saved route in the route list. */
export interface RouteSummary {
  name: string
  distance: unknown
}

/** Values persisted for a new or edited route. */
export interface RouteInput {
  name: string
  departing: string
  arriving: string
  color: string
  points: [x: number, y: number, altitudeMeters: number, referenceId: string][]
}

/** Everything needed to render the route details panel, in the map page or the pop-out window. */
export interface RouteDetailsView {
  mode: RouteMode
  heading: string
  routeName: string
  departing: string
  arriving: string
  color: string
  points: WaypointRow[]
  tableEditable: boolean
  emptyText: string
  /** Keyed by `${index}:${field}`. */
  invalidCells: Record<string, InvalidCell>
  /** Climb/descent height for a new route's vertical takeoff and landing points, in feet. */
  verticalSeparationFt: number
  verticalSeparationError: string
  hasVerticalPoints: boolean
}

/** Messages sent from the route panel pop-out window to the map page. */
export type RoutePanelWindowMessage = 'routePanelReady' | 'closePanel'

/** Message sent from the map page to the route panel pop-out window. */
export interface RoutePanelUpdateMessage {
  action: 'updateContent'
  details: RouteDetailsView
}

export type AlertKind = 'success' | 'info' | 'warning' | 'danger'

export interface ConfirmOptions {
  heading: string
  message: string
  confirmLabel?: string
  kind?: AlertKind
}

export type Notify = (kind: AlertKind, title: string, message?: string) => void

export type ConfirmAction = (options: ConfirmOptions) => Promise<boolean>
