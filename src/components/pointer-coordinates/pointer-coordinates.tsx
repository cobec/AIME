/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useState } from 'react'
import type MapView from '@arcgis/core/views/MapView.js'
import './pointer-coordinates.css'

interface Props {
  mapView: MapView | null
}

/** Shows the latitude/longitude under the pointer on the 2D map. */
export default function PointerCoordinates({ mapView }: Props) {
  const [text, setText] = useState('')

  useEffect(() => {
    if (!mapView) return
    const handle = mapView.on('pointer-move', (move) => {
      const coordinates = mapView.toMap(move)
      if (coordinates) {
        setText(`Lat: ${coordinates.latitude}  Long: ${coordinates.longitude}`)
      }
    })
    return () => handle.remove()
  }, [mapView])

  return <div className='pointer-coordinates'>{text}</div>
}