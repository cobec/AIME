/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useEffect, useRef, useState } from 'react'
import Graphic from '@arcgis/core/Graphic.js'
import type Polyline from '@arcgis/core/geometry/Polyline.js'

export type ElevationProfileElement = HTMLElementTagNameMap['arcgis-elevation-profile']

function setProfileInput(profile: ElevationProfileElement, input: Graphic | Polyline | null) {
  // ArcGIS only shows the Flight Plan series when the profile has a selected feature.
  if (input instanceof Graphic) {
    profile.feature = input
  } else {
    profile.feature = undefined
    profile.elevationInfo = undefined
    profile.geometry = input
  }
}

/** Shows or hides a profile's chart; a profile whose view is inactive (inert) stays hidden. */
export function setProfileChartVisible(profile: ElevationProfileElement, visible: boolean) {
  profile.hideLegend = !visible
  profile.hideChart = !visible
  const reference = profile.referenceElement
  const view = typeof reference === 'string' ? document.getElementById(reference) : reference
  profile.hidden = !visible || !!view?.inert
}

/** Drives the 2D and 3D elevation profiles that chart a route against the ground. */
export function useElevationProfiles() {
  const profiles = useRef<{ '2d': ElevationProfileElement | null, '3d': ElevationProfileElement | null }>({ '2d': null, '3d': null })
  const [profile2D, setProfile2D] = useState<ElevationProfileElement | null>(null)
  const [profile3D, setProfile3D] = useState<ElevationProfileElement | null>(null)

  const profile2DRef = useCallback((element: ElevationProfileElement | null) => {
    profiles.current['2d'] = element
    setProfile2D(element)
  }, [])

  const profile3DRef = useCallback((element: ElevationProfileElement | null) => {
    profiles.current['3d'] = element
    setProfile3D(element)
  }, [])

  useEffect(() => {
    for (const profile of [profile2D, profile3D]) {
      profile?.componentOnReady().then(() => {
        profile.analysis.profiles = [
          { type: 'ground' },
          { type: 'input', id: 'MSL', title: 'Flight Plan' },
        ]
      }, (error) => console.error('Could not initialize the elevation profile:', error))
    }
  }, [profile2D, profile3D])

  const setProfiles = useCallback((input: Graphic | Polyline | null, visible: boolean) => {
    for (const profile of [profiles.current['2d'], profiles.current['3d']]) {
      if (!profile) continue
      setProfileInput(profile, input)
      setProfileChartVisible(profile, visible)
    }
  }, [])

  /** Moves the profile into the view being switched to. */
  const transferProfile = useCallback((is3D: boolean) => {
    const source = is3D ? profiles.current['2d'] : profiles.current['3d']
    const target = is3D ? profiles.current['3d'] : profiles.current['2d']
    if (!source || !target) return
    setProfileInput(target, source.feature ?? source.geometry ?? null)
    source.hidden = true
    setProfileChartVisible(target, !source.hideChart)
  }, [])

  return { profile2DRef, profile3DRef, setProfiles, transferProfile }
}
