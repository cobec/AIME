/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useContext } from 'react'
import { NotificationsContext } from '../components/notifications/notifications-context'

/** Returns the stable `notify` and `confirmAction` functions from NotificationsProvider. */
export function useNotifications() {
  const api = useContext(NotificationsContext)
  if (!api) {
    throw new Error('useNotifications must be used inside NotificationsProvider.')
  }
  return api
}
