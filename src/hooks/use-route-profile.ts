/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useEffect, useRef, useState } from 'react'
import Graphic from '@arcgis/core/Graphic.js'
import type ArcGISMap from '@arcgis/core/Map.js'
import Point from '@arcgis/core/geometry/Point.js'
import type Polyline from '@arcgis/core/geometry/Polyline.js'
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js'
import type GraphicsLayer from '@arcgis/core/layers/GraphicsLayer.js'
import { buildRouteProfile, type RouteProfile } from '../services/route-profile.service'
import { errorMessage } from '../utils/error-message'
import { FEET_PER_METER } from '../utils/waypoints'

/** Waits for edits such as vertex drags to settle before re-querying ground and obstacles. */
const UPDATE_DELAY_MS = 250

export interface RouteProfileState {
  visible: boolean
  hasRoute: boolean
  loading: boolean
  profile: RouteProfile | null
  error: string
}

/** A point on the map to mark while the pointer is over the profile. */
export interface ProfileHover {
  x: number
  y: number
  altitudeFt: number | null
}

const hoverSymbol = {
  type: 'simple-marker',
  style: 'circle',
  size: 10,
  color: [255, 255, 255, 0.9],
  outline: { color: [0, 0, 0, 0.8], width: 1.5 },
} as const

/** Builds the route elevation profile (ground, flight plan, and obstacles) and marks hovered points on the map. */
export function useRouteProfile(map: ArcGISMap, obstaclesLayer: FeatureLayer, hoverLayer: GraphicsLayer) {
  const [state, setState] = useState<RouteProfileState>({ visible: false, hasRoute: false, loading: false, profile: null, error: '' })
  const pending = useRef<{ timer?: number, abort?: AbortController }>({})
  const spatialReference = useRef<Polyline['spatialReference'] | null>(null)

  const cancelPending = useCallback(() => {
    window.clearTimeout(pending.current.timer)
    pending.current.abort?.abort()
    pending.current = {}
  }, [])

  useEffect(() => cancelPending, [cancelPending])

  const setProfiles = useCallback((input: Graphic | Polyline | null, visible: boolean) => {
    cancelPending()
    hoverLayer.removeAll()
    const geometry = input instanceof Graphic ? input.geometry : input
    const route = geometry?.type === 'polyline' && geometry.paths[0]?.length >= 2 ? geometry : null
    if (!route || !visible) {
      setState({ visible, hasRoute: false, loading: false, profile: null, error: '' })
      return
    }
    spatialReference.current = route.spatialReference
    const load = (delayMs: number) => {
      setState((current) => ({ ...current, visible, hasRoute: true, loading: true, error: '' }))
      const abort = new AbortController()
      const timer = window.setTimeout(() => {
        buildRouteProfile(route, map.ground, obstaclesLayer, abort.signal).then((profile) => {
          if (abort.signal.aborted) return
          setState({ visible, hasRoute: true, loading: false, profile, error: '' })
          // The obstacle service is throttling; try again once its limit resets (cancelled if the route changes first).
          if (profile.obstacleRetryMs != null) {
            pending.current = { timer: window.setTimeout(() => load(0), profile.obstacleRetryMs) }
          }
        }, (error) => {
          if (abort.signal.aborted) return
          console.error('Could not build the elevation profile:', error)
          setState({ visible, hasRoute: true, loading: false, profile: null, error: errorMessage(error) })
        })
      }, delayMs)
      pending.current = { timer, abort }
    }
    load(UPDATE_DELAY_MS)
  }, [cancelPending, hoverLayer, map, obstaclesLayer])

  const setHover = useCallback((hover: ProfileHover | null) => {
    hoverLayer.removeAll()
    if (!hover || !spatialReference.current) return
    hoverLayer.add(new Graphic({
      geometry: new Point({
        x: hover.x,
        y: hover.y,
        z: hover.altitudeFt == null ? undefined : hover.altitudeFt / FEET_PER_METER,
        spatialReference: spatialReference.current,
      }),
      symbol: hoverSymbol,
    }))
  }, [hoverLayer])

  return { state, setProfiles, setHover }
}
