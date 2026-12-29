/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Notify, RouteDetailsView, RoutePanelUpdateMessage } from '../types/aime.types'

/**
 * Opens the route details in a separate window and keeps that window in sync. While the
 * window is open the in-page details panel is hidden.
 */
export function useRoutePanelPopout(details: RouteDetailsView, notify: Notify) {
  const popout = useRef<Window | null>(null)
  const latestDetails = useRef(details)
  const [poppedOut, setPoppedOut] = useState(false)

  const postDetails = useCallback(() => {
    const target = popout.current
    if (target && !target.closed) {
      const message: RoutePanelUpdateMessage = { action: 'updateContent', details: latestDetails.current }
      target.postMessage(message, window.location.origin)
    }
  }, [])

  useEffect(() => {
    latestDetails.current = details
    postDetails()
  }, [details, postDetails])

  useEffect(() => {
    const restore = () => {
      popout.current = null
      setPoppedOut(false)
    }
    const onMessage = (event: MessageEvent) => {
      if (!popout.current || event.source !== popout.current || event.origin !== window.location.origin) {
        return
      }
      if (event.data === 'routePanelReady') {
        postDetails()
      } else if (event.data === 'closePanel') {
        restore()
      }
    }
    const onFocus = () => {
      if (popout.current?.closed) {
        restore()
      }
    }
    window.addEventListener('message', onMessage)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('focus', onFocus)
    }
  }, [postDetails])

  const popOut = useCallback(() => {
    const opened = window.open(`${import.meta.env.BASE_URL}route-panel`, '_blank', 'width=500,height=600')
    if (!opened) {
      notify('warning', 'Pop-out blocked', 'Allow pop-ups for this site to open route details in a new window.')
      return
    }
    popout.current = opened
    setPoppedOut(true)
  }, [notify])

  return { poppedOut, popOut }
}
