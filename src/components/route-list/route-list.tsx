/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-list'
import '@esri/calcite-components/components/calcite-list-item'
import type { RouteWorkflowController, RouteWorkflowSnapshot } from '../../controllers/route-workflow.controller'
import { useNotifications } from '../../hooks/use-notifications'
import type { CalciteIconName } from '../../types/aime.types'
import { errorMessage } from '../../utils/error-message'

type RouteListAction = 'zoom' | 'edit' | 'delete'

const routeActions: readonly { action: RouteListAction, icon: CalciteIconName, text: string }[] = [
  { action: 'zoom', icon: 'zoom-to-object', text: 'Zoom to and show details' },
  { action: 'edit', icon: 'pencil', text: 'Edit route' },
  { action: 'delete', icon: 'trash', text: 'Delete route' },
]

interface Props {
  controller: RouteWorkflowController
  route: RouteWorkflowSnapshot
}

/** Saved routes; checking a route shows it on the map. */
export default function RouteList({ controller, route }: Props) {
  const { notify } = useNotifications()
  const list = useRef<HTMLElementTagNameMap['calcite-list']>(null)
  const { routes, selectedRoutes } = route

  // List items toggle their own `selected` state, so sync it from the controller every render.
  useLayoutEffect(() => {
    for (const item of list.current?.querySelectorAll('calcite-list-item') ?? []) {
      item.selected = selectedRoutes.has(item.value)
    }
  }, [routes, selectedRoutes])

  const runAction = (event: MouseEvent, name: string, action: RouteListAction) => {
    event.stopPropagation()
    controller.runRouteAction(name, action).catch((error) => {
      console.error('Route action failed:', error)
      notify('danger', 'Something went wrong', errorMessage(error))
    })
  }

  return (
    <calcite-list
      ref={list}
      label='Saved routes'
      filterEnabled
      filterPlaceholder='Search routes'
      loading={route.routesLoading}
      selectionMode='multiple'
      selectionAppearance='icon'
    >
      {routes.map(({ name, distance }) => (
        <calcite-list-item
          key={name}
          label={name}
          value={name}
          description={`Distance: ${distance} nautical miles`}
          oncalciteListItemSelect={(event) => {
            controller.toggleRoute(name, event.currentTarget.selected).catch((error) => {
              console.error('Could not select an existing route:', error)
              notify('danger', 'Could not select route', errorMessage(error))
            })
          }}
        >
          {routeActions.map(({ action, icon, text }) => (
            <calcite-action
              key={action}
              slot='actions-end'
              icon={icon}
              text={text}
              scale='s'
              onClick={(event) => runAction(event, name, action)}
            />
          ))}
        </calcite-list-item>
      ))}
    </calcite-list>
  )
}