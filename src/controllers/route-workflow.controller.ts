/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import Graphic from '@arcgis/core/Graphic.js';
import type ArcGISMap from '@arcgis/core/Map.js';
import Point from '@arcgis/core/geometry/Point.js';
import Polyline from '@arcgis/core/geometry/Polyline.js';
import type { SimpleLineSymbolProperties } from '@arcgis/core/symbols/SimpleLineSymbol.js';
import type MapView from '@arcgis/core/views/MapView.js';
import type SceneView from '@arcgis/core/views/SceneView.js';
import SketchViewModel from '@arcgis/core/widgets/Sketch/SketchViewModel.js';
import type { UpdateOptions, UpdateToolEventInfo } from '@arcgis/core/widgets/Sketch/types.js';
import type { ProposedWaypoint } from '../services/ibex-route-chat.service';
import type { AimeGraphicsLayers, AimeLayers } from '../services/map-layers.service';
import * as routing from '../services/routes.service';
import { buildBufferOverlap, buildCorridorOverlap } from '../services/route-protection-overlap.service';
import { findReferenceId, referenceSources } from '../services/waypoint-reference.service';
import type {
  ConfirmAction, InvalidCell, Notify, RouteMode, RouteSummary, ViewType, Waypoint, WaypointField,
  WaypointRow, WaypointRowAction,
} from '../types/aime.types';
import { errorMessage } from '../utils/error-message';
import {
  DEFAULT_VERTICAL_SEPARATION_FT, FEET_PER_METER, applyRowAction, invalidCellKey, positionKey, samePosition, toLngLat,
  toXY, verticalSeparationLimits, waypointFieldLimits,
} from '../utils/waypoints';

type View = MapView | SceneView;
type ViewElement = HTMLElementTagNameMap['arcgis-map'] | HTMLElementTagNameMap['arcgis-scene'];
type RouteGraphic = Graphic;
type Reshape = {
  sketch: SketchViewModel;
  graphic: RouteGraphic;
  syncing: boolean;
  removed: Map<string, Waypoint>;
};
/** A waypoint stacked directly above a route's first or last waypoint for vertical takeoff or landing. */
type VerticalPair = {
  ground: Waypoint;
  upper: Waypoint;
  /** The pair's last synced position, used to tell which of the two stacked points was moved. */
  x: number;
  y: number;
  /** The upper altitude was set by hand, so it no longer follows the climb/descent height. */
  manual: boolean;
};
type SaveField = 'name' | 'departing' | 'arriving';
type RouteListAction = 'zoom' | 'edit' | 'delete';

/** What the controller needs from the page that hosts the map views. */
export interface RouteWorkflowHost {
  map: ArcGISMap;
  layers: AimeLayers;
  graphicsLayers: AimeGraphicsLayers;
  getActiveViewType(): ViewType;
  getActiveView(): View;
  getActiveElement(): ViewElement | null;
  closePopup(): Promise<void>;
  setProfiles(input: Graphic | Polyline | null, visible: boolean): void;
  notify: Notify;
  confirmAction: ConfirmAction;
}

/** Immutable view of the route workflow for rendering. */
export interface RouteWorkflowSnapshot {
  readonly mode: RouteMode;
  readonly creating: boolean;
  readonly heading: string;
  readonly routeName: string;
  readonly departing: string;
  readonly arriving: string;
  readonly displayColor: string;
  readonly pickerColor: string;
  readonly draftColor: string;
  readonly points: readonly WaypointRow[];
  readonly tableEditable: boolean;
  readonly tableEmptyText: string;
  readonly invalidCells: Readonly<Record<string, InvalidCell>>;
  /** Climb/descent height for the new route's vertical takeoff and landing points, in feet. */
  readonly verticalSeparationFt: number;
  readonly verticalSeparationError: string;
  readonly hasVerticalPoints: boolean;
  readonly canUndo: boolean;
  readonly canFinish: boolean;
  readonly hint: string;
  readonly saveDialogOpen: boolean;
  readonly saveForm: Readonly<Record<SaveField, string>>;
  readonly routeNameError: string;
  readonly routeNameFocusRequest: number;
  readonly savingRoute: boolean;
  readonly savingEdits: boolean;
  readonly routes: readonly RouteSummary[];
  readonly selectedRoutes: ReadonlySet<string>;
  readonly routesLoading: boolean;
}

export const routeColors = ['#00C5FF', '#FF9F1C', '#7BD389', '#FF5C8A', '#FFE066', '#B388FF'];

const keyboardIgnoredTargets = "input, textarea, [contenteditable='true'], calcite-input-text, calcite-input, calcite-dialog, calcite-dropdown, calcite-popover, calcite-combobox, calcite-color-picker";

const routeUpdateOptions: UpdateOptions = {
  tool: 'reshape',
  enableZ: true,
  enableScaling: false,
  enableRotation: false,
  toggleToolOnClick: false,
  reshapeOptions: { shapeOperation: 'none' },
};

function draftSymbol(color: string): SimpleLineSymbolProperties & { type: 'simple-line' } {
  return { type: 'simple-line', color, width: '3', style: 'short-dash' };
}

/**
 * Drives drawing, saving, selecting, reshaping, editing, and deleting drone routes.
 * The workflow is ported from the original imperative app: it mutates the ArcGIS layers
 * and sketches directly and publishes immutable snapshots for React via
 * `subscribe`/`getSnapshot` (useSyncExternalStore).
 *
 * session.mode is one of:
 *   "none"  - no route is active and the details panel is hidden
 *   "view"  - an existing route is selected and shown read-only
 *   "draw"  - a new route line is being sketched on the map
 *   "draft" - the new line is complete but unsaved; it can be reshaped and saved
 *   "edit"  - an existing route is being reshaped and its attributes edited
 */
export class RouteWorkflowController {
  private readonly host: RouteWorkflowHost;
  private readonly listeners = new Set<() => void>();
  private readonly snappingOptions;
  private readonly referenceSources;
  private mapView?: MapView;
  private drawSketch?: SketchViewModel;
  private started = false;

  private session: {
    mode: RouteMode;
    points: Waypoint[];
    redo: Waypoint[];
    graphic?: RouteGraphic;
    color: string;
    dirty: boolean;
    reshape?: Reshape;
    vertical: VerticalPair[];
  } = {
    mode: 'none',
    points: [],
    redo: [],
    graphic: undefined,
    color: routeColors[0],
    dirty: false,
    reshape: undefined,
    vertical: [],
  };

  private verticalSeparationFt: number = DEFAULT_VERTICAL_SEPARATION_FT;
  private verticalSeparationError = '';

  private tableEditable = false;
  private tableEmptyText = 'No waypoints';
  private invalidCells = new Map<string, InvalidCell>();

  private details = { departing: '', arriving: '', displayColor: '', pickerColor: '' };

  private saveDialogOpen = false;
  private saveForm: Record<SaveField, string> = { name: '', departing: '', arriving: '' };
  private autofilled: Partial<Record<'departing' | 'arriving', string>> = {};
  private routeNameError = '';
  private routeNameFocusRequest = 0;
  private savingRoute = false;
  private savingEdits = false;

  private routes: RouteSummary[] = [];
  private selected = new Set<string>();
  private routesLoading = true;
  // Replaces the old `routeList.contains(item)` check: bumps whenever the route list is rebuilt.
  private routesGeneration = 0;
  private readonly pendingRoutes = new Map<string, { token: object; request: Promise<void> }>();
  private pendingProfileSelection: { name: string; generation: number } | undefined;

  private snapshot: RouteWorkflowSnapshot;

  constructor(host: RouteWorkflowHost) {
    this.host = host;
    const { fixesLyr, uamFixes, navaidsLyr, airportsLyr, vertiportsLyr } = host.layers;
    this.referenceSources = referenceSources(host.layers);
    this.snappingOptions = {
      enabled: true,
      featureSources: [navaidsLyr, fixesLyr, airportsLyr, vertiportsLyr, uamFixes].map((layer) => ({ layer, enabled: true })),
    };
    this.snapshot = this.buildSnapshot();
  }

  //#region Store

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private buildSnapshot(): RouteWorkflowSnapshot {
    const { mode } = this.session;
    const creating = this.isCreating();
    const routeName: string = this.session.graphic?.attributes.route_name ?? '';
    return {
      mode,
      creating,
      heading: creating ? 'New route'
        : mode === 'edit' ? `Editing: ${routeName}`
        : this.session.graphic?.attributes.route_name ?? 'Route details',
      routeName,
      departing: this.details.departing,
      arriving: this.details.arriving,
      displayColor: this.details.displayColor,
      pickerColor: this.details.pickerColor,
      draftColor: this.session.color,
      points: this.session.points.map(({ x, y, z, ref }) => ({ x, y, z, ref })),
      tableEditable: this.tableEditable,
      tableEmptyText: this.tableEmptyText,
      invalidCells: Object.fromEntries(this.invalidCells),
      verticalSeparationFt: this.verticalSeparationFt,
      verticalSeparationError: this.verticalSeparationError,
      hasVerticalPoints: this.verticalPairs().length > 0,
      canUndo: mode === 'draw' && this.session.points.length > 0,
      canFinish: this.session.points.length >= 2,
      hint: mode === 'draw'
        ? 'Click the map to add waypoints. Double-click or press Enter to finish. Press Esc to cancel.'
        : 'Drag vertices or edit the waypoint table, then click Save.',
      saveDialogOpen: this.saveDialogOpen,
      saveForm: { ...this.saveForm },
      routeNameError: this.routeNameError,
      routeNameFocusRequest: this.routeNameFocusRequest,
      savingRoute: this.savingRoute,
      savingEdits: this.savingEdits,
      routes: this.routes,
      selectedRoutes: new Set(this.selected),
      routesLoading: this.routesLoading,
    };
  }

  /** Publishes the current state (the old updateRouteUI). */
  private updateRouteUI() {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }

  //#endregion

  //#region Views

  /**
   * Gives the controller the 2D map view: creates the route drawing sketch and loads the saved routes
   * the first time. Returns a function that releases the sketch.
   */
  attachMapView(mapView: MapView) {
    this.mapView = mapView;
    const drawSketch = new SketchViewModel({
      layer: this.host.graphicsLayers.pointGraphicsLyr,
      view: mapView,
      updateOnGraphicClick: false,
      snappingOptions: this.snappingOptions,
      labelOptions: { enabled: true },
      tooltipOptions: { enabled: true },
    });
    this.drawSketch = drawSketch;
    const handles = this.bindDrawSketch(drawSketch);
    if (!this.started) {
      this.started = true;
      this.populateExistingRoutes([]);
    }
    return () => {
      for (const handle of handles) {
        handle.remove();
      }
      if (this.drawSketch === drawSketch) {
        this.drawSketch = undefined;
        this.mapView = undefined;
      }
      this.endReshape();
      drawSketch.destroy();
    };
  }

  /** Wires route selection (map clicks) and popup actions for a view once it is ready. Returns an unbind function. */
  bindView(type: ViewType, element: ViewElement) {
    const view: View = element.view;
    const clickHandle = view.on('click', async (event) => {
      if (type !== this.host.getActiveViewType() || (this.session.mode !== 'none' && this.session.mode !== 'view')) {
        return;
      }
      try {
        const { results } = await view.hitTest(event, { include: this.host.layers.existingRoutesLyr });
        const graphic = results.find((result) => result.type === 'graphic')?.graphic;
        if (graphic && (this.session.mode === 'none' || this.session.mode === 'view')) {
          this.showRouteDetails(graphic);
          await element.openPopup({ features: [graphic] });
        }
      } catch (error) {
        console.error('Could not select an existing route:', error);
      }
    });

    const popup = element.popupElement;
    if (!popup) throw new Error('The ArcGIS view did not initialize its popup.');
    const listeners = new AbortController();
    popup.addEventListener('arcgisTriggerAction', ({ detail }) => {
      const graphic = popup.selectedFeature;
      if (!graphic || type !== this.host.getActiveViewType()) {
        return;
      }
      if (detail.action.id === 'edit-attributes') {
        this.startEditing(graphic).catch((error) => {
          this.clearRouteDetails();
          console.error('Could not start editing the route:', error);
          this.host.notify('danger', 'Could not start editing the route', errorMessage(error));
        });
      } else if (detail.action.id === 'delete-route') {
        this.deleteRouteWithConfirmation(graphic.attributes.route_name);
      }
    }, { signal: listeners.signal });

    return () => {
      clickHandle.remove();
      listeners.abort();
    };
  }

  private requireMapView() {
    if (!this.mapView) throw new Error('The 2D map is not ready yet.');
    return this.mapView;
  }

  private requireDrawSketch() {
    if (!this.drawSketch) throw new Error('The 2D map is not ready yet.');
    return this.drawSketch;
  }
  //#endregion

  //#region Shared Helpers

  private isCreating() {
    return this.session.mode === 'draw' || this.session.mode === 'draft';
  }

  private routePolyline(points: Waypoint[]) {
    return new Polyline({
      hasZ: true,
      spatialReference: this.requireMapView().spatialReference,
      paths: [points.map(({ x, y, z }) => [x, y, z])],
    });
  }

  private setProfiles(input: Graphic | Polyline | null, visible: boolean) {
    this.host.setProfiles(input, visible);
  }

  /** Ports WaypointTable.setPoints: shows the session points and resets cell edits. */
  private setTable({ editable = false, emptyText = this.tableEmptyText } = {}) {
    this.tableEditable = editable;
    this.tableEmptyText = emptyText;
    this.invalidCells.clear();
  }

  private refreshWaypoints() {
    // The old table re-rendered here, which dropped any invalid cell highlights.
    this.invalidCells.clear();
    this.setProfiles(this.session.points.length >= 2 ? this.routePolyline(this.session.points) : null, true);
    this.updateRouteUI();
  }

  private handleTableChange() {
    this.session.dirty = true;
    if (this.session.reshape) {
      this.applyPointsToReshapeGraphic();
    }
    this.setProfiles(this.routePolyline(this.session.points), true);
    this.updateRouteUI();
  }

  //#endregion

  //#region Waypoint Table

  /** Applies text typed into a waypoint table cell (the old WaypointTable.handleInput). */
  editWaypointCell(index: number, field: WaypointField, rawText: string) {
    const point = this.session.points[index];
    if (!point) {
      throw new Error('The edited table row has no matching waypoint.');
    }
    const text = rawText.trim();
    if (field === 'ref') {
      point.ref = text;
      this.handleTableChange();
      return;
    }

    const { min, max, message } = waypointFieldLimits[field];
    const value = Number(text);
    const valid = text !== '' && Number.isFinite(value) && value >= min && value <= max;
    const key = invalidCellKey(index, field);
    if (!valid) {
      this.invalidCells.set(key, { text: rawText, message });
      this.updateRouteUI();
      return;
    }
    this.invalidCells.delete(key);

    if (field === 'alt') {
      point.z = value / FEET_PER_METER;
      for (const pair of this.verticalPairs()) {
        if (pair.upper === point) pair.manual = true;
      }
      this.applyVerticalSeparation();
    } else {
      let [longitude, latitude] = toLngLat(point.x, point.y);
      if (field === 'lon') {
        longitude = value;
      } else {
        latitude = value;
      }
      [point.x, point.y] = toXY(longitude, latitude);
      this.linkVerticalPositions();
    }
    this.handleTableChange();
  }

  /** Inserts, moves, or deletes a waypoint from the table's row menu. */
  applyWaypointRowAction(index: number, op: WaypointRowAction) {
    if (!applyRowAction(this.session.points, index, op)) {
      return;
    }
    this.session.vertical = this.verticalPairs();
    this.invalidCells.clear();
    this.handleTableChange();
  }

  /** Sets the new route's climb/descent height from the details panel. */
  setVerticalSeparation(rawText: string) {
    const text = rawText.trim();
    const value = Number(text);
    const { min, max, message } = verticalSeparationLimits;
    if (text === '' || !Number.isFinite(value) || value < min || value > max) {
      this.verticalSeparationError = message;
      this.updateRouteUI();
      return;
    }
    this.verticalSeparationError = '';
    this.verticalSeparationFt = value;
    for (const pair of this.session.vertical) {
      pair.manual = false;
    }
    if (this.applyVerticalSeparation()) {
      this.handleTableChange();
    } else {
      this.updateRouteUI();
    }
  }

  //#endregion

  //#region Vertical Takeoff and Landing

  private resetVerticalSeparation() {
    this.verticalSeparationFt = DEFAULT_VERTICAL_SEPARATION_FT;
    this.verticalSeparationError = '';
  }

  /** Stacked pairs that are still next to each other; reordering or inserting rows unlinks a pair. */
  private verticalPairs() {
    const { points } = this.session;
    return this.session.vertical.filter(({ ground, upper }) => {
      const index = points.indexOf(ground);
      return index >= 0 && Math.abs(points.indexOf(upper) - index) === 1;
    });
  }

  /** Adds a climb point above the first waypoint and a descent point above the last one. */
  private addVerticalPoints() {
    const points = this.session.points;
    // Ibex or snapping can repeat an end point; the managed climb/descent points replace those repeats.
    while (points.length > 2 && samePosition(points[1], [points[0].x, points[0].y])) {
      points.splice(1, 1);
    }
    while (points.length > 2 && samePosition(points[points.length - 2], [points[points.length - 1].x, points[points.length - 1].y])) {
      points.splice(points.length - 2, 1);
    }
    const stack = (ground: Waypoint): VerticalPair => ({
      ground,
      upper: { x: ground.x, y: ground.y, z: ground.z, ref: ground.ref },
      x: ground.x,
      y: ground.y,
      manual: false,
    });
    const climb = stack(points[0]);
    const descent = stack(points[points.length - 1]);
    points.splice(1, 0, climb.upper);
    points.splice(points.length - 1, 0, descent.upper);
    this.session.vertical = [climb, descent];
    this.applyVerticalSeparation();

    for (const pair of this.session.vertical) {
      // The ground elevation and Ref ID usually arrive after the points are stacked.
      pair.upper.ready = pair.ground.ready?.then(() => {
        if (!this.session.vertical.includes(pair)) return;
        pair.upper.ref ||= pair.ground.ref;
        if (this.applyVerticalSeparation() && this.session.reshape && !this.session.reshape.syncing) {
          this.applyPointsToReshapeGraphic();
        }
        this.refreshWaypoints();
      });
    }
  }

  /** Recognizes stacked end points on a saved route so they stay together while it is reshaped. */
  private findVerticalPairs(): VerticalPair[] {
    const points = this.session.points;
    const pairs: VerticalPair[] = [];
    const add = (ground: Waypoint, upper: Waypoint) => {
      if (samePosition(upper, [ground.x, ground.y])) {
        pairs.push({ ground, upper, x: ground.x, y: ground.y, manual: true });
      }
    };
    if (points.length >= 3) add(points[0], points[1]);
    if (points.length >= 4) add(points[points.length - 1], points[points.length - 2]);
    return pairs;
  }

  /** Keeps each managed upper point the climb/descent height above its ground point. Returns true if a point changed. */
  private applyVerticalSeparation() {
    const offset = this.verticalSeparationFt / FEET_PER_METER;
    let changed = false;
    for (const pair of this.verticalPairs()) {
      const z = pair.ground.z + offset;
      if (!pair.manual && pair.upper.z !== z) {
        pair.upper.z = z;
        changed = true;
      }
    }
    return changed;
  }

  /** Moves the other point of a stacked pair when one of them is moved. Returns true if a point changed. */
  private linkVerticalPositions() {
    let changed = false;
    for (const pair of this.verticalPairs()) {
      const { ground, upper } = pair;
      const groundMoved = ground.x !== pair.x || ground.y !== pair.y;
      const upperMoved = upper.x !== pair.x || upper.y !== pair.y;
      if (groundMoved !== upperMoved) {
        const [moved, other] = groundMoved ? [ground, upper] : [upper, ground];
        other.x = moved.x;
        other.y = moved.y;
        changed = true;
      }
      pair.x = ground.x;
      pair.y = ground.y;
    }
    return changed;
  }

  //#endregion

  //#region Waypoint Lookups

  private createWaypoint([x, y, z]: number[], { queryElevation }: { queryElevation: boolean }) {
    const point: Waypoint = { x, y, z: z ?? 0, ref: '' };
    const geometry = new Point({ x, y, spatialReference: this.requireMapView().spatialReference });
    let elevationChanged = false;
    point.ready = Promise.all([
      queryElevation && this.host.map.ground.queryElevation(geometry).then((result) => {
        if (result.geometry.z == null) {
          throw new Error('No elevation was returned for the waypoint.');
        }
        point.z = result.geometry.z;
        elevationChanged = true;
      }),
      findReferenceId(this.referenceSources, geometry).then((ref) => {
        point.ref ||= ref;
      }),
    ]).catch((error) => {
      console.error('Could not look up waypoint elevation or reference:', error);
    }).finally(() => {
      if (this.mapView && this.session.points.includes(point)) {
        // A slow lookup can finish after the draft line was built; keep the line's elevation in sync.
        if (elevationChanged && this.session.reshape && !this.session.reshape.syncing) {
          this.applyPointsToReshapeGraphic();
        }
        this.refreshWaypoints();
      }
    });
    return point;
  }

  // Matches the waypoints to a sketched path in place, keeping each waypoint's reference ID and elevation.
  private alignPoints(path: number[][], { useZ, restore }: { useZ: boolean; restore?: Map<string, Waypoint> }) {
    const points = this.session.points;
    if (path.length === points.length) {
      path.forEach(([x, y, z], index) => {
        Object.assign(points[index], { x, y }, useZ && z != null ? { z } : {});
      });
      return;
    }
    const aligned = [];
    let next = 0;
    for (const coordinates of path) {
      let match = next;
      while (match < points.length && !samePosition(points[match], coordinates)) {
        match++;
      }
      if (match < points.length) {
        aligned.push(points[match]);
        next = match + 1;
      } else {
        const [x, y] = coordinates;
        aligned.push(restore?.get(positionKey({ x, y })) ?? this.createWaypoint(coordinates, { queryElevation: !useZ }));
      }
    }
    points.splice(0, points.length, ...aligned);
  }

  //#endregion

  //#region Create New Route

  private bindDrawSketch(drawSketch: SketchViewModel) {
    return [drawSketch.on('create', (event) => {
      if (this.session.mode !== 'draw') {
        return;
      }
      const info = event.toolEventInfo;
      if (info?.type === 'vertex-add') {
        const index = info.vertices?.[0]?.vertexIndex ?? this.session.points.length;
        this.session.points.length = Math.min(this.session.points.length, index);
        this.session.redo = [];
        const added = info.added.every((coordinate) => typeof coordinate === 'number')
          ? (info.added.length ? [info.added] : [])
          : info.added.filter(Array.isArray);
        this.session.points.push(...added.map((coordinates) => this.createWaypoint(coordinates, { queryElevation: true })));
        this.refreshWaypoints();
      } else if (event.state === 'complete') {
        this.completeDrawing(event.graphic);
      } else if (event.state === 'cancel') {
        // Esc inside the map cancels the sketch. If the user keeps the route, continue as a draft.
        this.cancelRouteCreation().then((discarded) => {
          if (!discarded && this.session.mode === 'draw') {
            this.startDraft();
          }
        });
      }
    }),

    // The SketchViewModel only reports undo/redo, so mirror its vertex stack here.
    drawSketch.on('undo', () => {
      if (this.session.mode === 'draw') {
        const point = this.session.points.pop();
        if (!point) return;
        this.session.redo.push(point);
        this.refreshWaypoints();
      }
    }),

    drawSketch.on('redo', () => {
      if (this.session.mode === 'draw') {
        const point = this.session.redo.pop();
        if (!point) return;
        this.session.points.push(point);
        this.refreshWaypoints();
      }
    })];
  }

  /** Starts drawing a new route on the 2D map. */
  async startRouteCreation() {
    if (this.host.getActiveViewType() !== '2d' || this.isCreating()) {
      return;
    }
    if (!(await this.leaveCurrentRoute())) {
      return;
    }
    await this.host.closePopup();
    Object.assign(this.session, {
      mode: 'draw',
      points: [],
      redo: [],
      graphic: undefined,
      dirty: false,
      color: routeColors[this.routes.length % routeColors.length],
      vertical: [],
    });
    this.resetVerticalSeparation();
    this.requireDrawSketch().polylineSymbol = draftSymbol(this.session.color);
    this.setTable({ emptyText: 'Click the map to add waypoints.' });
    this.setProfiles(null, true);
    this.updateRouteUI();
    this.requireMapView().focus();
    this.requireDrawSketch().create('polyline', { hasZ: true });
  }

  /** Loads reviewed chat waypoints into the same unsaved draft used by the manual editor. */
  async startProposedRoute(waypoints: ProposedWaypoint[]) {
    const view = this.requireMapView();
    const checkReady = () => {
      if (this.host.getActiveViewType() !== '2d' || this.mapView !== view) {
        throw new Error('Switch to the 2D map to apply the proposed route.');
      }
      if (this.isCreating() || this.session.mode === 'edit' || this.savingRoute || this.savingEdits) {
        throw new Error('Finish or cancel the current route before applying the proposed route.');
      }
    };
    checkReady();
    await this.host.closePopup();
    checkReady();
    const points = waypoints.map(({ longitude, latitude }) =>
      this.createWaypoint(toXY(longitude, latitude), { queryElevation: true }),
    );
    this.resetSaveDialog();
    Object.assign(this.session, {
      points,
      redo: [],
      graphic: undefined,
      dirty: false,
      color: routeColors[this.routes.length % routeColors.length],
      vertical: [],
    });
    this.resetVerticalSeparation();
    try {
      await this.startDraft({ openSaveDialog: false });
    } catch (error) {
      if (this.session.points === points) this.endRouteCreation();
      throw error;
    }
    if (this.session.points !== points) return false;

    try {
      await view.goTo(this.routePolyline(points));
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        this.host.notify('warning', 'Draft created, but the map could not zoom to it', errorMessage(error));
      }
    }
    return this.session.points === points;
  }

  finishDrawing() {
    if (this.session.mode !== 'draw') {
      return;
    }
    if (this.session.points.length < 2) {
      this.host.notify('warning', 'Add at least two waypoints', 'Click the map to add another waypoint before finishing.');
      return;
    }
    this.drawSketch?.complete();
  }

  undoWaypoint() {
    if (this.session.mode === 'draw' && this.drawSketch?.canUndo()) {
      this.drawSketch.undo();
    }
  }

  private async completeDrawing(graphic: RouteGraphic | null | undefined) {
    this.host.graphicsLayers.pointGraphicsLyr.removeAll();
    const geometry = graphic?.geometry;
    this.alignPoints(geometry?.type === 'polyline' ? geometry.paths[0] ?? [] : [], { useZ: false });
    if (this.session.points.length < 2) {
      this.host.notify('warning', 'Add at least two waypoints', 'A route needs a start and an end. Start drawing again.');
      this.session.points.length = 0;
      this.refreshWaypoints();
      this.drawSketch?.create('polyline', { hasZ: true });
      return;
    }
    await this.startDraft();
  }

  private async startDraft({ openSaveDialog = true } = {}) {
    const points = this.session.points;
    this.session.mode = 'draft';
    this.addVerticalPoints();
    this.host.graphicsLayers.pointGraphicsLyr.removeAll();
    this.updateRouteUI();
    // Give pending elevation and Ref ID lookups a moment so the draft starts complete, but don't block on slow services.
    await Promise.race([
      Promise.all(points.map((point) => point.ready)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
    if (this.session.mode !== 'draft' || this.session.points !== points) {
      return;
    }
    this.setTable({ editable: true });
    const graphic = new Graphic({ geometry: this.routePolyline(points), symbol: draftSymbol(this.session.color) });
    await this.startReshape(this.requireMapView(), graphic);
    if (this.session.mode !== 'draft' || this.session.points !== points) return;
    if (openSaveDialog) {
      this.openSaveDialog();
    } else {
      this.refreshWaypoints();
    }
  }

  private autofill(field: 'departing' | 'arriving', value = '') {
    if (!this.saveForm[field] || this.saveForm[field] === this.autofilled[field]) {
      this.saveForm[field] = value;
      this.autofilled[field] = value;
    }
  }

  private warnInvalidWaypoints() {
    if (!this.invalidCells.size) {
      return false;
    }
    this.host.notify('warning', 'Fix the highlighted waypoint values',
      'Cells outlined in red have invalid values. Hover over a cell to see why.');
    return true;
  }

  /** Opens the "Save As New Route" dialog for the draft. */
  openSaveDialog() {
    if (this.session.mode !== 'draft' || this.warnInvalidWaypoints()) {
      return;
    }
    this.autofill('departing', this.session.points[0]?.ref);
    this.autofill('arriving', this.session.points.at(-1)?.ref);
    this.saveDialogOpen = true;
    this.updateRouteUI();
  }

  /** Closes the save dialog ("Keep Editing", or the dialog closing itself). */
  closeSaveDialog() {
    if (!this.saveDialogOpen) return;
    this.saveDialogOpen = false;
    this.updateRouteUI();
  }

  private resetSaveDialog() {
    this.saveForm = { name: '', departing: '', arriving: '' };
    this.autofilled = {};
    this.routeNameError = '';
  }

  private markRouteNameInvalid(message: string) {
    this.routeNameError = message;
    this.routeNameFocusRequest++;
    this.updateRouteUI();
  }

  /** Records text typed into the save dialog. */
  setSaveField(field: SaveField, value: string) {
    this.saveForm[field] = value;
    if (field === 'name') {
      this.routeNameError = '';
    }
    this.updateRouteUI();
  }

  /** Changes the new route's color from the save dialog's picker. */
  setDraftColor(value: unknown) {
    if (typeof value !== 'string' || !value) {
      return;
    }
    this.session.color = value;
    if (this.session.mode === 'draft' && this.session.reshape) {
      this.session.reshape.graphic.symbol = draftSymbol(this.session.color);
    }
    this.updateRouteUI();
  }

  /** Saves the draft as a new route. */
  async saveNewRoute() {
    const name = this.saveForm.name.trim();
    if (this.savingRoute || this.session.mode !== 'draft') {
      return;
    }
    if (!name) {
      this.markRouteNameInvalid('Enter a route name.');
      return;
    }
    if (this.warnInvalidWaypoints()) {
      return;
    }

    this.savingRoute = true;
    this.updateRouteUI();
    const { uamLyr } = this.host.layers;
    try {
      if (await routing.routeNameExists(uamLyr, name)) {
        this.markRouteNameInvalid(`A route named "${name}" already exists. Choose a different name.`);
        return;
      }
      await routing.saveNewRoute(uamLyr, this.requireMapView().spatialReference, {
        name,
        departing: this.saveForm.departing.trim(),
        arriving: this.saveForm.arriving.trim(),
        color: this.session.color,
        points: this.session.points.map(({ x, y, z, ref }) => [x, y, z, ref]),
      });
    } catch (error) {
      console.error('Could not save the new route:', error);
      this.host.notify('danger', 'Could not save the route', errorMessage(error));
      return;
    } finally {
      this.savingRoute = false;
      this.updateRouteUI();
    }

    this.host.notify('success', `Route "${name}" saved`);
    const visibleRoutes = [...this.selected, name];
    this.endRouteCreation();
    this.resetSaveDialog();
    await this.populateExistingRoutes(visibleRoutes);
    const graphic = this.findRouteGraphic(name);
    // endRouteCreation reset the mode, which TypeScript's narrowing from earlier checks can't see.
    if (graphic && (this.session.mode as RouteMode) === 'none') {
      this.showRouteDetails(graphic);
    }
  }

  /** Cancels drawing or the unsaved draft. Resolves true when the new route was discarded. */
  async cancelRouteCreation({ confirm = true } = {}) {
    if (!this.isCreating()) {
      return true;
    }
    if (confirm && this.session.points.length >= 2) {
      const discard = await this.host.confirmAction({
        heading: 'Discard this route?',
        message: `The ${this.session.points.length} waypoints you've added will be lost.`,
        confirmLabel: 'Discard route',
      });
      if (!discard) {
        return false;
      }
    }
    this.endRouteCreation();
    return true;
  }

  private endRouteCreation() {
    Object.assign(this.session, { mode: 'none', points: [], redo: [], dirty: false, vertical: [] });
    this.drawSketch?.cancel();
    this.endReshape();
    this.host.graphicsLayers.pointGraphicsLyr.removeAll();
    this.saveDialogOpen = false;
    this.setTable();
    this.setProfiles(null, false);
    this.updateRouteUI();
  }

  //#endregion

  //#region Reshape Session (shared by new drafts and existing route edits)

  private async startReshape(view: View, graphic: RouteGraphic) {
    this.endReshape();
    const { routeEditGraphicLyr } = this.host.graphicsLayers;
    const sketch = new SketchViewModel({
      view,
      layer: routeEditGraphicLyr,
      updateOnGraphicClick: false,
      snappingOptions: this.snappingOptions,
      tooltipOptions: { enabled: true },
    });
    const reshape: Reshape = { sketch, graphic, syncing: false, removed: new Map() };
    const isCurrent = () => this.session.reshape === reshape && !reshape.syncing;
    this.session.reshape = reshape;
    routeEditGraphicLyr.add(graphic);

    sketch.on('update', ({ state, toolEventInfo }) => {
      if (!isCurrent()) {
        return;
      }
      if (state === 'complete') {
        // Clicking off the line ends the update; keep the route editable until Save or Cancel.
        this.keepReshapeActive(reshape);
      } else if (toolEventInfo && ['vertex-add', 'vertex-remove', 'reshape', 'reshape-stop', 'move', 'move-stop'].includes(toolEventInfo.type)) {
        this.syncPointsFromReshape(reshape, toolEventInfo);
      }
    });
    const syncHistory = () => {
      if (isCurrent()) {
        this.syncPointsFromReshape(reshape);
      }
    };
    sketch.on('undo', syncHistory);
    sketch.on('redo', syncHistory);
    // The Delete key removes the whole graphic when no vertex is selected; put it back.
    sketch.on('delete', () => {
      if (this.session.reshape === reshape) {
        routeEditGraphicLyr.add(graphic);
        this.keepReshapeActive(reshape);
      }
    });

    await sketch.update([graphic], routeUpdateOptions);
  }

  private keepReshapeActive(reshape: Reshape) {
    setTimeout(() => {
      if (this.session.reshape === reshape && !reshape.sketch.updateGraphics.length) {
        reshape.sketch.update([reshape.graphic], routeUpdateOptions).catch((error) => {
          console.error('Could not resume route reshaping:', error);
        });
      }
    });
  }

  private syncPointsFromReshape(reshape: Reshape, info?: UpdateToolEventInfo) {
    const geometry = reshape.graphic.geometry;
    if (geometry?.type !== 'polyline') {
      throw new Error('Cannot reshape a route without polyline geometry.');
    }
    const path = geometry.paths[0];
    const vertices = info && 'vertices' in info ? info.vertices : [];
    if (info?.type === 'vertex-add') {
      for (const { vertexIndex } of [...vertices].sort((a, b) => a.vertexIndex - b.vertexIndex)) {
        this.session.points.splice(vertexIndex, 0, this.createWaypoint(path[vertexIndex], { queryElevation: false }));
      }
    } else if (info?.type === 'vertex-remove') {
      for (const { vertexIndex } of [...vertices].sort((a, b) => b.vertexIndex - a.vertexIndex)) {
        const [removed] = this.session.points.splice(vertexIndex, 1);
        if (removed) {
          reshape.removed.set(positionKey(removed), removed);
        }
      }
    }
    this.alignPoints(path, { useZ: true, restore: reshape.removed });
    this.session.vertical = this.verticalPairs();
    // Wait for the drag to end: replacing the graphic mid-drag would interrupt it.
    if (info?.type !== 'reshape' && info?.type !== 'move' && this.linkVerticalPositions()) {
      setTimeout(() => {
        if (this.session.reshape === reshape) this.applyPointsToReshapeGraphic();
      });
    }
    this.session.dirty = true;
    this.refreshWaypoints();
  }

  private applyPointsToReshapeGraphic() {
    const reshape = this.session.reshape;
    if (!reshape) return;
    reshape.syncing = true;
    reshape.sketch.cancel();
    reshape.graphic.geometry = this.routePolyline(this.session.points);
    reshape.syncing = false;
    this.keepReshapeActive(reshape);
  }

  private endReshape() {
    const reshape = this.session.reshape;
    if (!reshape) {
      return;
    }
    this.session.reshape = undefined;
    reshape.sketch.cancel();
    reshape.sketch.destroy();
    this.host.graphicsLayers.routeEditGraphicLyr.removeAll();
  }

  //#endregion

  //#region Select Existing Route

  private showRouteDetails(graphic: RouteGraphic) {
    const { attributes, geometry } = graphic;
    if (geometry?.type !== 'polyline') {
      throw new Error('Cannot display route details without polyline geometry.');
    }
    this.pendingProfileSelection = undefined;
    this.endReshape();
    Object.assign(this.session, {
      mode: 'view',
      graphic,
      dirty: false,
      vertical: [],
      points: geometry.paths[0].map(([x, y, z], index) => ({
        x, y, z: z ?? 0, ref: attributes.navReference[index] ?? '',
      })),
    });
    this.details = {
      departing: attributes.departing_fac ?? '',
      arriving: attributes.arriving_fac ?? '',
      displayColor: attributes.display_color ?? '',
      pickerColor: attributes.display_color ?? '',
    };
    this.setTable();
    this.setProfiles(graphic, true);
    this.updateRouteUI();
  }

  private clearRouteDetails() {
    this.endReshape();
    Object.assign(this.session, { mode: 'none', graphic: undefined, points: [], dirty: false, vertical: [] });
    this.setTable();
    this.setProfiles(null, false);
    this.updateRouteUI();
  }

  /** Ends whatever route activity is in progress, asking before discarding work. Resolves false if the user stays. */
  async leaveCurrentRoute() {
    if (this.session.mode === 'edit') {
      return this.cancelEdits();
    }
    if (this.isCreating()) {
      return this.cancelRouteCreation();
    }
    return true;
  }

  /** Handles a saved route being checked or unchecked in the route list. */
  async toggleRoute(routeName: string, selected: boolean) {
    if (selected) {
      this.selected.add(routeName);
    } else {
      this.selected.delete(routeName);
    }
    this.updateRouteUI();

    if (!selected) {
      if (this.pendingProfileSelection?.name === routeName
        && this.pendingProfileSelection.generation === this.routesGeneration) {
        this.pendingProfileSelection = undefined;
      }
      if (this.session.graphic?.attributes.route_name === routeName) {
        if (!(await this.leaveCurrentRoute())) {
          this.selected.add(routeName);
          this.updateRouteUI();
          return;
        }
        this.clearRouteDetails();
        await this.host.closePopup();
      }
      if (!this.selected.has(routeName)) await this.setRouteVisibility(routeName, false);
      return;
    }

    const selection = { name: routeName, generation: this.routesGeneration };
    const canShowProfile = this.session.mode === 'none' || this.session.mode === 'view';
    if (canShowProfile) this.pendingProfileSelection = selection;
    await this.setRouteVisibility(routeName, true);
    if (this.pendingProfileSelection !== selection) return;
    this.pendingProfileSelection = undefined;
    if (!this.selected.has(routeName) || this.routesGeneration !== selection.generation
      || (this.session.mode !== 'none' && this.session.mode !== 'view')) return;

    const graphic = this.findRouteGraphic(routeName);
    if (graphic && this.session.graphic !== graphic) {
      this.showRouteDetails(graphic);
      await this.host.closePopup();
    }
  }

  /** Runs a route list item action: zoom to and show, edit, or delete. */
  async runRouteAction(routeName: string, action: RouteListAction) {
    if (!routeName) {
      throw new Error('The selected route list item has no name.');
    }
    if (action === 'delete') {
      await this.deleteRouteWithConfirmation(routeName);
      return;
    }

    this.pendingProfileSelection = undefined;
    this.selected.add(routeName);
    this.updateRouteUI();
    await this.setRouteVisibility(routeName, true);
    const graphic = this.findRouteGraphic(routeName);
    if (!graphic) {
      return;
    }

    if (action === 'edit') {
      await this.startEditing(graphic);
    } else if (action === 'zoom') {
      if (this.session.graphic !== graphic) {
        if (!(await this.leaveCurrentRoute())) {
          return;
        }
        await this.host.closePopup();
        this.showRouteDetails(graphic);
      }
      const extent = graphic.geometry?.extent;
      if (!extent) throw new Error(`Route "${routeName}" has no extent.`);
      await this.host.getActiveView().goTo(extent.clone().expand(1.5));
    }
  }

  //#endregion

  //#region Edit Existing Route

  private async startEditing(graphic: RouteGraphic) {
    if (this.session.mode === 'edit' && this.session.graphic === graphic) {
      return;
    }
    if (!(await this.leaveCurrentRoute())) {
      return;
    }
    await this.host.closePopup();
    this.showRouteDetails(graphic);
    this.session.mode = 'edit';
    this.session.vertical = this.findVerticalPairs();
    this.setTable({ editable: true });
    this.updateRouteUI();

    const editableGraphic = graphic.clone();
    editableGraphic.geometry = this.routePolyline(this.session.points);
    editableGraphic.symbol = {
      type: 'simple-line',
      color: 'cyan',
      style: 'dash',
      width: '4px',
    };
    await this.startReshape(this.host.getActiveView(), editableGraphic);
  }

  /** Cancels editing an existing route. Resolves true when the edits were discarded. */
  async cancelEdits({ confirm = true } = {}) {
    if (this.session.mode !== 'edit') {
      return true;
    }
    const { graphic } = this.session;
    if (!graphic) throw new Error('No route is currently being edited.');
    if (confirm && this.session.dirty) {
      const discard = await this.host.confirmAction({
        heading: 'Discard your changes?',
        message: `Unsaved changes to "${graphic.attributes.route_name}" will be lost.`,
        confirmLabel: 'Discard changes',
      });
      if (!discard) {
        return false;
      }
    }
    this.showRouteDetails(graphic);
    return true;
  }

  /** Records departing/arriving facility edits in the details form. */
  setEditDetails(field: 'departing' | 'arriving', value: string) {
    this.details = { ...this.details, [field]: value };
    if (this.session.mode === 'edit') {
      this.session.dirty = true;
    }
    this.updateRouteUI();
  }

  /** Tracks the floating route color picker without applying it. */
  setPickerColor(value: unknown) {
    if (typeof value !== 'string') return;
    this.details = { ...this.details, pickerColor: value };
    this.updateRouteUI();
  }

  /** Applies the floating color picker's color to the route ("Confirm Color"). */
  confirmEditColor() {
    const color = this.details.pickerColor;
    this.details = { ...this.details, displayColor: color };
    if (this.session.mode === 'edit') {
      this.session.dirty = true;
    }
    this.updateRouteUI();
  }

  /** Saves the edited route's attributes and waypoints. */
  async saveEdits() {
    if (this.savingEdits || this.session.mode !== 'edit' || this.warnInvalidWaypoints()) {
      return;
    }
    const routeName = this.session.graphic?.attributes.route_name;
    if (!routeName) {
      this.host.notify('danger', 'Could not save route changes', 'No route is currently being edited.');
      return;
    }

    this.savingEdits = true;
    this.updateRouteUI();
    try {
      await routing.saveRouteEdits(this.host.layers.uamLyr, {
        name: routeName,
        departing: this.details.departing,
        arriving: this.details.arriving,
        color: this.details.displayColor,
        points: this.session.points.map(({ x, y, z, ref }) => [...toLngLat(x, y), z, ref]),
      });
    } catch (error) {
      console.error('Could not save the route edits:', error);
      this.host.notify('danger', `Could not save changes to "${routeName}"`, errorMessage(error));
      return;
    } finally {
      this.savingEdits = false;
      this.updateRouteUI();
    }

    this.host.notify('success', `Saved changes to "${routeName}"`);
    this.endReshape();
    this.session.mode = 'view';
    this.session.dirty = false;
    this.setTable();
    this.updateRouteUI();

    await this.populateExistingRoutes();
    const graphic = this.findRouteGraphic(routeName);
    if (this.session.mode === 'view' && this.session.graphic?.attributes.route_name === routeName) {
      if (graphic) {
        this.showRouteDetails(graphic);
      } else {
        this.clearRouteDetails();
      }
    }
  }

  //#endregion

  //#region Delete Route

  async deleteRouteWithConfirmation(routeName: string) {
    const confirmed = await this.host.confirmAction({
      heading: 'Delete route?',
      message: `"${routeName}" and all of its waypoints will be permanently deleted. This can't be undone.`,
      confirmLabel: 'Delete route',
    });
    if (!confirmed) {
      return;
    }
    try {
      await routing.deleteRoute(this.host.layers.uamLyr, routeName);
    } catch (error) {
      console.error(`Could not delete route "${routeName}":`, error);
      this.host.notify('danger', `Could not delete "${routeName}"`, errorMessage(error));
      return;
    }

    if (this.session.graphic?.attributes.route_name === routeName) {
      this.clearRouteDetails();
    }
    await this.host.closePopup();
    this.host.notify('success', `Route "${routeName}" deleted`);
    await this.populateExistingRoutes([...this.selected].filter((name) => name !== routeName));
  }

  //#endregion

  //#region Saved Routes

  setRouteProtectionView(is3D: boolean) {
    const { routeBufferLyr, routeCorridorLyr } = this.host.graphicsLayers;
    routeBufferLyr.visible = !is3D;
    routeCorridorLyr.visible = is3D;
  }

  /** Rebuilds the route list and redraws the selected routes. Resolves once they are displayed. */
  async populateExistingRoutes(selectedItems: string[] = [...this.selected]) {
    const { existingRoutesLyr, uamLyr } = this.host.layers;
    this.pendingRoutes.clear();
    existingRoutesLyr.removeAll();
    this.host.graphicsLayers.routeBufferLyr.removeAll();
    this.host.graphicsLayers.routeCorridorLyr.removeAll();

    this.routesLoading = true;
    this.updateRouteUI();
    try {
      const routes = await routing.fetchRouteSummaries(uamLyr);
      this.routes = routes;
      this.routesGeneration++;
      this.selected = new Set(routes.map(({ name }) => name).filter((name) => selectedItems.includes(name)));
      this.updateRouteUI();
      await Promise.all([...this.selected].map((routeName) => this.setRouteVisibility(routeName, true)));
    } catch (error) {
      console.error('Could not load the existing routes:', error);
      this.host.notify('danger', 'Could not load routes', errorMessage(error));
    } finally {
      this.routesLoading = false;
      this.updateRouteUI();
    }
  }

  private findRouteGraphic(routeName: string) {
    return this.host.layers.existingRoutesLyr.graphics.find((graphic) => graphic.attributes.route_name === routeName);
  }

  // Resolves when the route is drawn (or removed). Concurrent requests for one route share a load.
  private setRouteVisibility(routeName: string, selected: boolean) {
    if (!selected) {
      this.pendingRoutes.delete(routeName);
      const { routeBufferLyr, routeCorridorLyr } = this.host.graphicsLayers;
      for (const layer of [this.host.layers.existingRoutesLyr, routeBufferLyr, routeCorridorLyr]) {
        layer.removeMany(layer.graphics.filter(({ attributes }) =>
          attributes.route_name === routeName || attributes.collisionRoutes?.includes(routeName),
        ).toArray());
      }
      return Promise.resolve();
    }
    if (this.findRouteGraphic(routeName)) {
      return Promise.resolve();
    }
    const pending = this.pendingRoutes.get(routeName);
    if (pending) {
      return pending.request;
    }
    const token = {};
    const request = this.loadRoute(routeName, token).finally(() => {
      if (this.pendingRoutes.get(routeName)?.token === token) {
        this.pendingRoutes.delete(routeName);
      }
    });
    this.pendingRoutes.set(routeName, { token, request });
    return request;
  }

  private async loadRoute(routeName: string, token: object) {
    const { spatialReference } = this.requireMapView();
    try {
      const features = await routing.queryRouteFeatures(this.host.layers.uamLyr, spatialReference, routeName);
      if (this.pendingRoutes.get(routeName)?.token !== token) {
        return;
      }
      const { routeGraphic, bufferGraphic, corridorGraphic } = routing.buildRouteGraphics(features, spatialReference);
      const { routeBufferLyr, routeCorridorLyr } = this.host.graphicsLayers;
      routeBufferLyr.graphics.add(bufferGraphic, 0);
      this.host.layers.existingRoutesLyr.add(routeGraphic);
      if (corridorGraphic) {
        routeCorridorLyr.add(corridorGraphic);
      } else {
        this.host.notify('warning', `No 3D protection corridor for "${routeName}"`, 'One or more waypoints have a missing or invalid altitude.');
      }
      this.addRouteProtectionOverlaps(routeName, bufferGraphic, corridorGraphic);
    } catch (error) {
      console.error(`Could not display route "${routeName}":`, error);
      this.host.notify('danger', `Could not display route "${routeName}"`, errorMessage(error));
    }
  }

  private addRouteProtectionOverlaps(routeName: string, buffer: Graphic, corridor: Graphic | null) {
    const { routeBufferLyr, routeCorridorLyr } = this.host.graphicsLayers;
    const addOverlaps = (layer: typeof routeBufferLyr, graphic: Graphic, build: typeof buildBufferOverlap) => {
      const otherRoutes = layer.graphics.filter((other) =>
        other !== graphic && !other.attributes.collisionRoutes,
      );
      for (const other of otherRoutes) {
        try {
          const overlap = build(graphic, other);
          if (overlap) layer.add(overlap);
        } catch (error) {
          const message = `Could not compare route protection for "${routeName}" and "${other.attributes.route_name}"`;
          console.error(message, error);
          this.host.notify('warning', message, errorMessage(error));
        }
      }
    };

    addOverlaps(routeBufferLyr, buffer, buildBufferOverlap);
    if (corridor) addOverlaps(routeCorridorLyr, corridor, buildCorridorOverlap);
  }

  //#endregion

  //#region Keyboard Shortcuts and Panels

  /** Document keydown handler for route drawing and editing shortcuts. */
  handleKeyDown = (event: KeyboardEvent) => {
    const path = event.composedPath();
    if (event.defaultPrevented || path.some((element) => element instanceof Element && element.matches(keyboardIgnoredTargets))) {
      return;
    }
    const key = event.key;
    if (this.session.mode === 'draw') {
      // Inside the map, the SketchViewModel already handles Enter, Esc, Z, and R.
      const activeElement = this.host.getActiveElement();
      if (activeElement && path.includes(activeElement)) {
        return;
      }
      if (key === 'Enter') {
        this.finishDrawing();
      } else if (key === 'Escape') {
        this.cancelRouteCreation();
      } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
        this.undoWaypoint();
      } else {
        return;
      }
    } else if (key === 'Escape' && this.session.mode === 'draft' && !this.saveDialogOpen) {
      this.cancelRouteCreation();
    } else if (key === 'Escape' && this.session.mode === 'edit') {
      this.cancelEdits();
    } else {
      return;
    }
    event.preventDefault();
  };

  /** The route details panel's close button: leave the route (asking first) and hide the panel. */
  async handleDetailsPanelClose() {
    if (await this.leaveCurrentRoute()) {
      this.clearRouteDetails();
      await this.host.closePopup();
    }
  }

  //#endregion
}
