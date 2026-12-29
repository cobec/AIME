/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect } from 'react'
import '@esri/calcite-components/components/calcite-shell'
import AppHeader, { type AppHeaderLink } from '../app-header/app-header'

const links: readonly AppHeaderLink[] = [
  { text: 'Home', to: '/' },
  { text: 'Airspace' },
  { text: 'Environmental' },
]

/** The route development page (a placeholder shell with the AIME header). */
export default function RoutesPage() {
  useEffect(() => {
    document.title = 'AIME Route Development'
  }, [])

  return (
    <calcite-shell>
      <AppHeader links={links} />
    </calcite-shell>
  )
}