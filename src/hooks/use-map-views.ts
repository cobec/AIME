/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useEffect, useRef, useState } from 'react'
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js'
import type MapView from '@arcgis/core/views/MapView.js'
import type SceneView from '@arcgis/core/views/SceneView.js'
import { apply2DAirspaceSymbology, apply3DAirspaceSymbology, basemapFor } from '../services/map-layers.service'
import type { ViewType } from '../types/aime.types'

export type MapElement = HTMLElementTagNameMap['arcgis-map']
export type SceneElement = HTMLElementTagNameMap['arcgis-scene']
export type ViewElement = MapElement | SceneElement

/** Hooks a view switch runs at fixed points of the switch sequence. */
export interface SwitchViewSteps {
  /** Asked first; resolve false to stay on the current view (e.g. unsaved route work). */
  canLeave(): Promise<boolean>
  /** Runs before the viewpoint is copied (e.g. stop measuring). */
  prepare(): Promise<unknown>
  /** Runs once the next view is interactive (e.g. move the elevation profile across). */
  transfer(is3D: boolean): void
}

function configurePopup(viewElement: ViewElement) {
  const popup = viewElement.popupElement
  if (!popup) {
    throw new Error('The ArcGIS view did not initialize its popup.')
  }
  popup.dockEnabled = true
  popup.dockOptions = { position: 'bottom-right', breakpoint: false }
}

/**
 * Owns the 2D map and 3D scene elements: tracks when each view is ready, which one is
 * active, and performs the imperative 2D/3D switch (classes, inert, viewpoint, basemap,
 * airspace symbology) ported from the original app.
 */
export function useMapViews(classAirspaceLyr: FeatureLayer) {
  const elements = useRef<{ map: MapElement | null, scene: SceneElement | null }>({ map: null, scene: null })
  const [mapElement, setMapElement] = useState<MapElement | null>(null)
  const [sceneElement, setSceneElement] = useState<SceneElement | null>(null)
  const [mapView, setMapView] = useState<MapView | null>(null)
  const [sceneView, setSceneView] = useState<SceneView | null>(null)
  const [sceneFailed, setSceneFailed] = useState(false)
  const [activeViewType, setActiveViewType] = useState<ViewType>('2d')
  const activeViewTypeRef = useRef<ViewType>('2d')
  const switching = useRef(false)

  const mapRef = useCallback((element: MapElement | null) => {
    elements.current.map = element
    setMapElement(element)
  }, [])

  const sceneRef = useCallback((element: SceneElement | null) => {
    elements.current.scene = element
    setSceneElement(element)
  }, [])

  useEffect(() => {
    if (!mapElement) return
    let cancelled = false
    mapElement.viewOnReady().then(() => {
      if (cancelled) return
      configurePopup(mapElement)
      setMapView(mapElement.view)
    }, (error) => {
      console.error('Could not initialize the ArcGIS map:', error)
    })
    return () => {
      cancelled = true
    }
  }, [mapElement])

  useEffect(() => {
    if (!sceneElement) return
    let cancelled = false
    sceneElement.viewOnReady().then(() => {
      if (cancelled) return
      configurePopup(sceneElement)
      setSceneView(sceneElement.view)
    }, (error) => {
      console.error('Could not initialize the ArcGIS scene:', error)
      if (!cancelled) setSceneFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [sceneElement])

  const getActiveViewType = useCallback(() => activeViewTypeRef.current, [])

  const getActiveElement = useCallback((): ViewElement | null => {
    return activeViewTypeRef.current === '3d' ? elements.current.scene : elements.current.map
  }, [])

  const getActiveView = useCallback((): MapView | SceneView => {
    const element = getActiveElement()
    if (!element) throw new Error('The ArcGIS view is not ready yet.')
    return element.view
  }, [getActiveElement])

  const closePopup = useCallback(async () => {
    await getActiveElement()?.closePopup()
  }, [getActiveElement])

  const switchView = useCallback(async (next: ViewType, steps: SwitchViewSteps) => {
    const { map: currentMap, scene } = elements.current
    if (switching.current || next === activeViewTypeRef.current || !currentMap || !scene) {
      return
    }
    switching.current = true
    if (!(await steps.canLeave())) {
      switching.current = false
      return
    }
    const is3D = next === '3d'
    const nextElement: ViewElement = is3D ? scene : currentMap
    const activeElement: ViewElement = is3D ? currentMap : scene
    nextElement.classList.add('activating-view')
    nextElement.classList.remove('inactive-view')
    try {
      await nextElement.viewOnReady()
      const nextView = nextElement.view
      await steps.prepare()
      await activeElement.closePopup()
      nextView.viewpoint = activeElement.view.viewpoint.clone()

      // Both views share one Map; update it through the view rather than the hook argument.
      const sharedMap = nextView.map
      if (sharedMap) {
        sharedMap.basemap = basemapFor(is3D)
      }
      if (is3D) {
        apply3DAirspaceSymbology(classAirspaceLyr)
      } else {
        apply2DAirspaceSymbology(classAirspaceLyr)
      }

      activeElement.classList.add('inactive-view')
      activeElement.inert = true
      nextElement.inert = false
      steps.transfer(is3D)
      activeViewTypeRef.current = next
      setActiveViewType(next)
    } catch (error) {
      nextElement.classList.add('inactive-view')
      console.error('Could not switch the ArcGIS view:', error)
    } finally {
      nextElement.classList.remove('activating-view')
      switching.current = false
    }
  }, [classAirspaceLyr])

  return {
    mapRef,
    sceneRef,
    mapElement,
    sceneElement,
    mapView,
    sceneView,
    sceneFailed,
    activeViewType,
    getActiveViewType,
    getActiveElement,
    getActiveView,
    closePopup,
    switchView,
  }
}
