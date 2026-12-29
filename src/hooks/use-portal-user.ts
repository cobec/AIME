/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useState } from 'react'
import { fetchSignedInUser, signIn, type PortalUser } from '../services/auth.service'

/**
 * Signs in to the Cobec portal (redirecting to the portal sign-in when needed) and loads
 * the signed-in user. `ready` turns true once sign-in has settled, successfully or not.
 */
export function usePortalUser() {
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<PortalUser | null>(null)

  useEffect(() => {
    let cancelled = false
    const signedIn = signIn()
    signedIn.finally(() => {
      if (!cancelled) setReady(true)
    }).catch(() => undefined)
    signedIn
      .then(fetchSignedInUser)
      .then((signedInUser) => {
        if (!cancelled) setUser(signedInUser)
      })
      .catch((error) => console.error('Could not load the ArcGIS portal user:', error))
    return () => {
      cancelled = true
    }
  }, [])

  return { ready, user }
}
