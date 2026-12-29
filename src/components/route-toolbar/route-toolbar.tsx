/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-action-bar'
import type { RouteWorkflowController, RouteWorkflowSnapshot } from '../../controllers/route-workflow.controller'
import './route-toolbar.css'

interface Props {
  controller: RouteWorkflowController
  route: RouteWorkflowSnapshot
}

/** Floating toolbar shown while a new route is being drawn or drafted. */
export default function RouteToolbar({ controller, route }: Props) {
  const { mode } = route

  return (
    <div className='route-toolbar' hidden={!route.creating}>
      <calcite-action-bar expandToggleDisabled layout='horizontal'>
        <calcite-action text='Undo' icon='undo' disabled={!route.canUndo} onClick={() => controller.undoWaypoint()} />
        <calcite-action
          text='Finish'
          icon='line-check'
          hidden={mode !== 'draw'}
          disabled={!route.canFinish}
          onClick={() => controller.finishDrawing()}
        />
        <calcite-action text='Save' icon='save' hidden={mode !== 'draft'} onClick={() => controller.openSaveDialog()} />
        <calcite-action text='Cancel' icon='x' onClick={() => controller.cancelRouteCreation()} />
      </calcite-action-bar>
      <div className='route-hint'>{route.hint}</div>
    </div>
  )
}