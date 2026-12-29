/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { createContext } from 'react'
import type { ConfirmAction, Notify } from '../../types/aime.types'

export interface NotificationsApi {
  notify: Notify
  confirmAction: ConfirmAction
}

/** Toast alerts and confirmation dialogs, provided by NotificationsProvider. */
export const NotificationsContext = createContext<NotificationsApi | null>(null)
