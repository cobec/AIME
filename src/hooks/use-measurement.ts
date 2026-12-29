/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useRef, useState } from 'react'
import type { ViewType } from '../types/aime.types'

export type MeasurementTool = 'distance' | 'area'

type MeasurementElement =
  | HTMLElementTagNameMap['arcgis-distance-measurement-2d']
  | HTMLElementTagNameMap['arcgis-direct-line-measurement-3d']
  | HTMLElementTagNameMap['arcgis-area-measurement-2d']
  | HTMLElementTagNameMap['arcgis-area-measurement-3d']

/**
 * Runs the distance/area measurement tools for whichever view is active. Tool changes are
 * queued so a clear always finishes before the next tool starts.
 */
export function useMeasurement(getActiveViewType: () => ViewType) {
  const active = useRef<MeasurementElement | undefined>(undefined)
  const operation = useRef<Promise<void>>(Promise.resolve())
  const [activeTool, setActiveTool] = useState<MeasurementTool | undefined>()
  const distance2DRef = useRef<HTMLElementTagNameMap['arcgis-distance-measurement-2d']>(null)
  const distance3DRef = useRef<HTMLElementTagNameMap['arcgis-direct-line-measurement-3d']>(null)
  const area2DRef = useRef<HTMLElementTagNameMap['arcgis-area-measurement-2d']>(null)
  const area3DRef = useRef<HTMLElementTagNameMap['arcgis-area-measurement-3d']>(null)

  const selectTool = useCallback((tool?: MeasurementTool) => {
    operation.current = operation.current.then(async () => {
      const current = active.current
      if (current) {
        await current.clear()
        current.hidden = true
        active.current = undefined
      }
      setActiveTool(tool)
      if (tool) {
        const is3D = getActiveViewType() === '3d'
        const next: MeasurementElement | null = tool === 'distance'
          ? (is3D ? distance3DRef.current : distance2DRef.current)
          : (is3D ? area3DRef.current : area2DRef.current)
        if (!next) throw new Error('The measurement tool is not ready yet.')
        active.current = next
        next.hidden = false
        await next.start()
      }
    }).catch((error) => console.error('Could not change the measurement tool:', error))
    return operation.current
  }, [getActiveViewType])

  return { activeTool, distance2DRef, distance3DRef, area2DRef, area3DRef, selectTool }
}
