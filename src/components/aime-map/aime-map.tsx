/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import '@arcgis/map-components/components/arcgis-area-measurement-2d'
import '@arcgis/map-components/components/arcgis-area-measurement-3d'
import '@arcgis/map-components/components/arcgis-basemap-gallery'
import '@arcgis/map-components/components/arcgis-compass'
import '@arcgis/map-components/components/arcgis-direct-line-measurement-3d'
import '@arcgis/map-components/components/arcgis-distance-measurement-2d'
import '@arcgis/map-components/components/arcgis-expand'
import '@arcgis/map-components/components/arcgis-map'
import '@arcgis/map-components/components/arcgis-navigation-toggle'
import '@arcgis/map-components/components/arcgis-scene'
import '@arcgis/map-components/components/arcgis-sketch'
import '@arcgis/map-components/components/arcgis-zoom'
import '@esri/calcite-components/components/calcite-block'
import '@esri/calcite-components/components/calcite-button'
import '@esri/calcite-components/components/calcite-icon'
import '@esri/calcite-components/components/calcite-panel'
import '@esri/calcite-components/components/calcite-shell'
import '@esri/calcite-components/components/calcite-shell-panel'
import { RouteWorkflowController } from '../../controllers/route-workflow.controller'
import { useMapViews, type SwitchViewSteps } from '../../hooks/use-map-views'
import { useMeasurement } from '../../hooks/use-measurement'
import { useNotifications } from '../../hooks/use-notifications'
import { usePortalUser } from '../../hooks/use-portal-user'
import { useRoutePanelPopout } from '../../hooks/use-route-panel-popout'
import { useRouteProfile } from '../../hooks/use-route-profile'
import { exportIntersectingFlights } from '../../services/cross-section.service'
import { createAimeMap } from '../../services/map-layers.service'
import type { RouteDetailsView, ViewType } from '../../types/aime.types'
import { errorMessage } from '../../utils/error-message'
import AnalysisTools from '../analysis-tools/analysis-tools'
import AppHeader, { type AppHeaderLink } from '../app-header/app-header'
import FeatureEditor from '../feature-editor/feature-editor'
import MapContents from '../map-contents/map-contents'
import MeasurementToolbar from '../measurement-toolbar/measurement-toolbar'
import PointerCoordinates from '../pointer-coordinates/pointer-coordinates'
import RouteChat from '../route-chat/route-chat'
import RouteColorPicker from '../route-color-picker/route-color-picker'
import RouteDetails, { type RouteDetailsActions } from '../route-details/route-details'
import RouteList from '../route-list/route-list'
import RouteProfileChart from '../route-profile/route-profile'
import RouteSaveDialog from '../route-save-dialog/route-save-dialog'
import RouteToolbar from '../route-toolbar/route-toolbar'
import SidePanel, { type SidePanelSection } from '../side-panel/side-panel'
import './aime-map.css'

const links: readonly AppHeaderLink[] = [
  { text: 'Routes', to: '/routes' },
  { text: 'Airspace' },
  { text: 'Environmental' },
]

/** The main AIME page: header plus the map workspace once the user is signed in. */
export default function AimeMap() {
  const { ready, user } = usePortalUser()

  useEffect(() => {
    document.title = 'Low Altitude Drone Routing System (LADRS)'
  }, [])

  return (
    <calcite-shell>
      <AppHeader links={links} user={user} />
      {ready && <AimeMapWorkspace />}
    </calcite-shell>
  )
}

/** The 2D map and 3D scene, the side panel tools, and the route details panel. */
function AimeMapWorkspace() {
  const { notify, confirmAction } = useNotifications()
  // Each page visit needs its own Map: destroying a view also destroys the Map it shows.
  const [{ map, layers, graphicsLayers }] = useState(createAimeMap)
  const {
    mapRef, sceneRef, mapView, sceneView, mapElement, sceneElement, sceneFailed, activeViewType,
    getActiveViewType, getActiveView, getActiveElement, closePopup, switchView,
  } = useMapViews(layers.classAirspaceLyr)
  const { activeTool, distance2DRef, distance3DRef, area2DRef, area3DRef, selectTool } = useMeasurement(getActiveViewType)
  const { state: profile, setProfiles, setHover: setProfileHover } = useRouteProfile(map, layers.obstaclesLyr, graphicsLayers.profileHoverLyr)
  const [controller] = useState(() => new RouteWorkflowController({
    map,
    layers,
    graphicsLayers,
    getActiveViewType,
    getActiveView,
    getActiveElement,
    closePopup,
    setProfiles,
    notify,
    confirmAction,
  }))
  const route = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const crossSectionSketch = useRef<HTMLElementTagNameMap['arcgis-sketch']>(null)

  const details = useMemo<RouteDetailsView>(() => ({
    mode: route.mode,
    heading: route.heading,
    routeName: route.routeName,
    departing: route.departing,
    arriving: route.arriving,
    color: route.displayColor,
    points: [...route.points],
    tableEditable: route.tableEditable,
    emptyText: route.tableEmptyText,
    invalidCells: { ...route.invalidCells },
    verticalSeparationFt: route.verticalSeparationFt,
    verticalSeparationError: route.verticalSeparationError,
    hasVerticalPoints: route.hasVerticalPoints,
  }), [route])
  const { poppedOut, popOut } = useRoutePanelPopout(details, notify)

  useEffect(() => {
    if (!mapView) return
    return controller.attachMapView(mapView)
  }, [controller, mapView])

  useEffect(() => {
    if (!mapView || !mapElement) return
    return controller.bindView('2d', mapElement)
  }, [controller, mapView, mapElement])

  useEffect(() => {
    if (!sceneView || !sceneElement) return
    return controller.bindView('3d', sceneElement)
  }, [controller, sceneView, sceneElement])

  useEffect(() => {
    document.addEventListener('keydown', controller.handleKeyDown)
    return () => document.removeEventListener('keydown', controller.handleKeyDown)
  }, [controller])

  useEffect(() => {
    if (!crossSectionSketch.current) return
    Object.assign(crossSectionSketch.current, {
      layer: graphicsLayers.airspaceWindow,
      availableCreateTools: ['polygon'],
      defaultCreateOptions: { hasZ: true },
      snappingOptions: {
        enabled: true,
        selfEnabled: false,
        featureSources: [{ layer: layers.classAirspaceLyr }],
      },
      tooltipOptions: { enabled: true },
      labelOptions: { enabled: true },
    })
  }, [graphicsLayers, layers])

  const switchSteps = useMemo<SwitchViewSteps>(() => ({
    canLeave: () => controller.leaveCurrentRoute(),
    prepare: () => selectTool(),
    transfer: (is3D) => {
      controller.setRouteProtectionView(is3D)
    },
  }), [controller, selectTool])

  const showView = useCallback((next: ViewType) => switchView(next, switchSteps), [switchView, switchSteps])

  const startCrossSection = async () => {
    if (getActiveViewType() !== '3d') {
      await showView('3d')
    }
    if (getActiveViewType() === '3d' && crossSectionSketch.current) {
      crossSectionSketch.current.hidden = false
    }
  }

  const is3D = activeViewType === '3d'
  // Popups would interrupt sketching and drop unsaved edits, so they're off while a route is being changed.
  const popupDisabled = route.mode !== 'none' && route.mode !== 'view'

  const detailsActions: RouteDetailsActions = {
    savingEdits: route.savingEdits,
    onClose: () => controller.handleDetailsPanelClose(),
    onPopOut: popOut,
    onEditDetails: (field, value) => controller.setEditDetails(field, value),
    onOpenColorPicker: () => setColorPickerOpen(true),
    onEditCell: (index, field, text) => controller.editWaypointCell(index, field, text),
    onRowAction: (index, op) => controller.applyWaypointRowAction(index, op),
    onVerticalSeparation: (text) => controller.setVerticalSeparation(text),
    onCancelEdits: () => controller.cancelEdits(),
    onSaveEdits: () => controller.saveEdits(),
  }

  const closeMapPopup = () => {
    mapElement?.closePopup()
  }

  const sections: readonly (readonly SidePanelSection[])[] = [
    [
      {
        id: 'map-content',
        text: 'Map Contents',
        icon: 'layers',
        description: 'Turn layers on or off, view legends, and filter features.',
        content: (
          <MapContents layers={layers} referenceElement={is3D ? 'inset-div' : 'view-div'} getActiveView={getActiveView} />
        ),
      },
    ],
    [
      {
        id: 'routes-container',
        text: 'Routes',
        icon: 'conditional-rules-path',
        description: 'Draw, draft with Ibex, and manage drone routes.',
        content: (
          <>
            <div className='section-intro'>
              <calcite-button
                iconStart='line'
                width='full'
                disabled={is3D}
                onClick={() => {
                  controller.startRouteCreation().catch((error) => {
                    console.error('Could not start drawing a route:', error)
                    notify('danger', 'Could not start drawing a route', errorMessage(error))
                  })
                }}
              >
                Create route
              </calcite-button>
              <p className='section-hint' hidden={is3D}>
                Click points on the 2D map to draw a route, then double-click to finish.
              </p>
              <p className='section-hint' hidden={!is3D}>
                <calcite-icon icon='information' scale='s' />
                Switch to the 2D view to draw a route.
              </p>
            </div>
            {/* Static hosts like GitHub Pages have no /api server for the assistant. */}
            {import.meta.env.MODE !== 'pages' && <RouteChat
              canApply={!!mapView && !is3D && !route.creating && route.mode !== 'edit' && !route.savingRoute && !route.savingEdits}
              applyHint={is3D ? 'Switch to the 2D map to apply the draft.'
                : !mapView ? 'Wait for the 2D map to load.'
                  : 'Finish or cancel the current route before applying this draft.'}
              onApply={(waypoints) => controller.startProposedRoute(waypoints)}
            />}
            <calcite-block heading='Saved routes' description='Check a route to show it on the map.' iconStart='list' expanded>
              <RouteList controller={controller} route={route} />
            </calcite-block>
          </>
        ),
      },
      {
        id: 'vertiports-container',
        text: 'Vertiports',
        icon: 'pins',
        description: 'Add and edit vertiport locations.',
        content: (
          <FeatureEditor
            buttonText='Create vertiport'
            layer={layers.vertiportsLyr}
            disabledLayer={layers.uamFixes}
            onOpen={closeMapPopup}
            tips={(
              <>
                <li>If <strong>New Feature</strong> is disabled, turn on the Vertiports layer and zoom in until it's visible.</li>
                <li>Press <kbd>Tab</kbd> to enter a precise latitude and longitude.</li>
                <li>Press <kbd>Enter</kbd> once to confirm the values, then again to place the feature.</li>
              </>
            )}
          />
        ),
      },
      {
        id: 'aam-fixes-container',
        text: 'AAM Fixes',
        icon: 'triangle',
        description: 'Add and edit advanced air mobility fixes.',
        content: (
          <FeatureEditor
            buttonText='Create fix'
            layer={layers.uamFixes}
            disabledLayer={layers.vertiportsLyr}
            onOpen={closeMapPopup}
            tips={(
              <>
                <li>If <strong>New Feature</strong> is disabled, turn on the AAM Fixes layer and zoom in until it's visible.</li>
                <li>Press <kbd>Tab</kbd> to enter a precise latitude and longitude.</li>
                <li>Press <kbd>Enter</kbd> once to confirm the values, then again to place the feature.</li>
                <li><em>Cannot insert duplicate key</em> means a fix with that name already exists. Choose a different name.</li>
              </>
            )}
          />
        ),
      },
    ],
    [
      {
        id: 'analysis-tools-container',
        text: 'Analysis Tools',
        icon: 'analysis',
        description: 'Analyze airspace and flight traffic.',
        content: <AnalysisTools onCrossSection={startCrossSection} />,
      },
    ],
  ]

  return (
    <>
      <SidePanel groups={sections} />

      <calcite-panel className='map-area'>
        <div className='map-views'>
          <arcgis-map
            ref={mapRef}
            id='view-div'
            map={map}
            center='-97, 39'
            zoom={3}
            popupComponentEnabled
            popupDisabled={popupDisabled}
          >
            <arcgis-zoom slot='top-left' />
            <arcgis-compass slot='top-left' />
            <arcgis-expand slot='bottom-left'>
              <arcgis-basemap-gallery referenceElement='view-div' />
            </arcgis-expand>
            <calcite-button
              slot='bottom-left'
              className='view-switch-button'
              kind='neutral'
              label='Switch to 3D'
              disabled={sceneFailed}
              onClick={() => showView('3d')}
            >
              3D
            </calcite-button>
            <MeasurementToolbar activeTool={activeTool} onSelect={selectTool} />
            <arcgis-distance-measurement-2d ref={distance2DRef} slot='bottom-right' unit='feet' hidden />
            <arcgis-area-measurement-2d ref={area2DRef} slot='bottom-right' hidden />
          </arcgis-map>
          {/* className and inert are toggled imperatively by the view switch, so they're rendered as constants. */}
          <arcgis-scene
            ref={sceneRef}
            id='inset-div'
            className='inactive-view'
            inert
            map={map}
            popupComponentEnabled
            popupDisabled={popupDisabled}
          >
            <arcgis-zoom slot='top-left' />
            <arcgis-navigation-toggle slot='top-left' />
            <arcgis-compass slot='top-left' />
            <calcite-button
              slot='bottom-left'
              className='view-switch-button'
              kind='neutral'
              label='Switch to 2D'
              onClick={() => showView('2d')}
            >
              2D
            </calcite-button>
            <arcgis-direct-line-measurement-3d ref={distance3DRef} slot='bottom-right' unit='feet' hidden />
            <arcgis-area-measurement-3d ref={area3DRef} slot='bottom-right' hidden />
            <arcgis-sketch
              ref={crossSectionSketch}
              slot='top-right'
              defaultGraphicsLayerDisabled
              hidden
              onarcgisCreate={({ detail }) => {
                if (detail.state !== 'complete') return
                exportIntersectingFlights(
                  { swimTraffic: layers.LARoutesLyr, adsbTracks: layers.adsbTracks },
                  detail.graphic?.geometry,
                ).then((count) => {
                  notify('success', 'Cross-section exported', `${count} intersecting flight${count === 1 ? '' : 's'} saved to intersecting_flights.xlsx.`)
                }, (error) => {
                  console.error('Could not calculate the airspace cross-section:', error)
                  notify('danger', 'Could not calculate the cross-section', errorMessage(error))
                })
              }}
            />
            <MeasurementToolbar activeTool={activeTool} onSelect={selectTool} />
          </arcgis-scene>
        </div>

        <RouteColorPicker
          open={colorPickerOpen}
          value={route.pickerColor}
          onChange={(value) => controller.setPickerColor(value)}
          onConfirm={() => {
            controller.confirmEditColor()
            setColorPickerOpen(false)
          }}
        />

        <RouteToolbar controller={controller} route={route} />

        <RouteSaveDialog controller={controller} route={route} />

        <PointerCoordinates mapView={mapView} />

        <div slot='footer' className='elevation-profile'>
          <RouteProfileChart state={profile} onHover={setProfileHover} />
        </div>
      </calcite-panel>

      <calcite-shell-panel slot='panel-end' width='m' hidden={route.mode === 'none' || poppedOut}>
        <RouteDetails details={details} actions={detailsActions} />
      </calcite-shell-panel>
    </>
  )
}