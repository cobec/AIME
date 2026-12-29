/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import '@esri/calcite-components/components/calcite-alert'
import '@esri/calcite-components/components/calcite-button'
import '@esri/calcite-components/components/calcite-dialog'
import type { AlertKind, ConfirmOptions } from '../../types/aime.types'
import { NotificationsContext } from './notifications-context'
import type { NotificationsApi } from './notifications-context'

const icons = { success: 'check-circle', info: 'information', warning: 'exclamation-mark-triangle', danger: 'exclamation-mark-triangle' } as const

interface AlertEntry {
  id: number
  kind: AlertKind
  title: string
  message: string
}

interface ConfirmEntry extends Required<ConfirmOptions> {
  id: number
  open: boolean
}

interface Props {
  children: ReactNode
}

/**
 * Renders toast-style calcite alerts and confirmation dialogs, and provides stable
 * `notify` and `confirmAction` functions to the app through context.
 */
export default function NotificationsProvider({ children }: Props) {
  const [alerts, setAlerts] = useState<AlertEntry[]>([])
  const [confirms, setConfirms] = useState<ConfirmEntry[]>([])
  const nextId = useRef(0)
  // Keyed by confirm dialog id; resolved when the dialog finishes closing.
  const pendingConfirms = useRef(new Map<number, { confirmed: boolean, resolve: (confirmed: boolean) => void }>())

  // Danger alerts stay open until dismissed so the message isn't missed.
  const notify = useCallback<NotificationsApi['notify']>((kind, title, message = '') => {
    const id = nextId.current++
    setAlerts((current) => [...current, { id, kind, title, message }])
  }, [])

  const confirmAction = useCallback<NotificationsApi['confirmAction']>(({ heading, message, confirmLabel = 'Confirm', kind = 'danger' }) => {
    return new Promise<boolean>((resolve) => {
      const id = nextId.current++
      pendingConfirms.current.set(id, { confirmed: false, resolve })
      setConfirms((current) => [...current, { id, heading, message, confirmLabel, kind, open: true }])
    })
  }, [])

  const api = useMemo(() => ({ notify, confirmAction }), [notify, confirmAction])

  const closeConfirm = (id: number, confirmed: boolean) => {
    const pending = pendingConfirms.current.get(id)
    if (pending) pending.confirmed = confirmed
    setConfirms((current) => current.map((entry) => entry.id === id ? { ...entry, open: false } : entry))
  }

  const removeConfirm = (id: number) => {
    const pending = pendingConfirms.current.get(id)
    pendingConfirms.current.delete(id)
    pending?.resolve(pending.confirmed)
    setConfirms((current) => current.filter((entry) => entry.id !== id))
  }

  return (
    <NotificationsContext value={api}>
      {children}
      {alerts.map((alert) => (
        <calcite-alert
          key={alert.id}
          open
          kind={alert.kind}
          icon={icons[alert.kind]}
          label={alert.title}
          placement='bottom'
          autoClose={alert.kind !== 'danger'}
          autoCloseDuration='medium'
          oncalciteAlertClose={() => setAlerts((current) => current.filter(({ id }) => id !== alert.id))}
        >
          <div slot='title'>{alert.title}</div>
          {alert.message && <div slot='message'>{alert.message}</div>}
        </calcite-alert>
      ))}
      {confirms.map((entry) => (
        <calcite-dialog
          key={entry.id}
          open={entry.open}
          heading={entry.heading}
          modal
          kind={entry.kind}
          width='s'
          oncalciteDialogClose={() => removeConfirm(entry.id)}
        >
          {entry.message}
          <calcite-button slot='footer-end' appearance='outline' kind='neutral' onClick={() => closeConfirm(entry.id, false)}>
            Cancel
          </calcite-button>
          <calcite-button slot='footer-end' kind={entry.kind === 'danger' ? 'danger' : 'brand'} onClick={() => closeConfirm(entry.id, true)}>
            {entry.confirmLabel}
          </calcite-button>
        </calcite-dialog>
      ))}
    </NotificationsContext>
  )
}
