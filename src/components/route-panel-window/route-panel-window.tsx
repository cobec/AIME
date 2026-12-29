/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useState } from 'react'
import type { RouteDetailsView, RoutePanelUpdateMessage, RoutePanelWindowMessage } from '../../types/aime.types'
import RouteDetails from '../route-details/route-details'
import './route-panel-window.css'

function postToOpener(message: RoutePanelWindowMessage) {
  window.opener?.postMessage(message, window.location.origin)
}

function isUpdateMessage(data: unknown): data is RoutePanelUpdateMessage {
  return typeof data === 'object' && data !== null
    && (data as Partial<RoutePanelUpdateMessage>).action === 'updateContent'
    && typeof (data as Partial<RoutePanelUpdateMessage>).details === 'object'
}

/**
 * The pop-out route details window. The map page posts the current route details here;
 * this window tells the map page when it's ready and when it closes.
 */
export default function RoutePanelWindow() {
  const [details, setDetails] = useState<RouteDetailsView | null>(null)

  useEffect(() => {
    document.title = 'Route Details'
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.opener && event.origin === window.location.origin && isUpdateMessage(event.data)) {
        setDetails(event.data.details)
      }
    }
    const onPageHide = () => postToOpener('closePanel')
    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', onPageHide)
    postToOpener('routePanelReady')
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [])

  return (
    <div className='route-panel-window'>
      {details && <RouteDetails details={details} />}
    </div>
  )
}