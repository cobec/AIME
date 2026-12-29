/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import NotificationsProvider from './components/notifications/notifications-provider'
import RoutePanelWindow from './components/route-panel-window/route-panel-window'
import RoutesPage from './components/routes-page/routes-page'

// The map page pulls in @arcgis/core, so only load it when it's shown.
const AimeMap = lazy(() => import('./components/aime-map/aime-map'))

function App() {
  return (
    <NotificationsProvider>
      <Routes>
        <Route path='/' element={<Suspense><AimeMap /></Suspense>} />
        {/* The pre-React app was served at /index.html, which existing OAuth redirect registrations use. */}
        <Route path='/index.html' element={<Suspense><AimeMap /></Suspense>} />
        <Route path='/routes' element={<RoutesPage />} />
        <Route path='/route-panel' element={<RoutePanelWindow />} />
      </Routes>
    </NotificationsProvider>
  )
}

export default App