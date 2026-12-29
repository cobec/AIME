/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useRef } from 'react'
import '@esri/calcite-components/components/calcite-button'
import '@esri/calcite-components/components/calcite-color-picker'
import '@esri/calcite-components/components/calcite-dialog'
import '@esri/calcite-components/components/calcite-input-text'
import '@esri/calcite-components/components/calcite-label'
import type { RouteWorkflowController, RouteWorkflowSnapshot } from '../../controllers/route-workflow.controller'

interface Props {
  controller: RouteWorkflowController
  route: RouteWorkflowSnapshot
}

/** "Save As New Route" dialog for naming and saving a drafted route. */
export default function RouteSaveDialog({ controller, route }: Props) {
  const nameInput = useRef<HTMLElementTagNameMap['calcite-input-text']>(null)
  const { saveForm, routeNameError, routeNameFocusRequest } = route

  useEffect(() => {
    if (routeNameFocusRequest) {
      nameInput.current?.setFocus?.()
    }
  }, [routeNameFocusRequest])

  return (
    <calcite-dialog
      heading='Save As New Route'
      outsideCloseDisabled
      modal
      scale='s'
      width='s'
      open={route.saveDialogOpen}
      oncalciteDialogClose={() => controller.closeSaveDialog()}
    >
      <div>
        <calcite-label>
          Route Name
          <calcite-input-text
            ref={nameInput}
            placeholder="Example: 'ORD to Chicago Downtown'"
            value={saveForm.name}
            status={routeNameError ? 'invalid' : 'idle'}
            validationMessage={routeNameError || 'Enter a route name.'}
            oncalciteInputTextInput={(event) => controller.setSaveField('name', event.currentTarget.value)}
          />
        </calcite-label>
        <calcite-label>
          Departing Facility
          <calcite-input-text
            value={saveForm.departing}
            oncalciteInputTextInput={(event) => controller.setSaveField('departing', event.currentTarget.value)}
          />
        </calcite-label>
        <calcite-label>
          Arriving Facility
          <calcite-input-text
            value={saveForm.arriving}
            oncalciteInputTextInput={(event) => controller.setSaveField('arriving', event.currentTarget.value)}
          />
        </calcite-label>
        <calcite-label>
          Display Color
          <calcite-color-picker
            scale='s'
            channelsDisabled
            savedDisabled
            value={route.draftColor}
            oncalciteColorPickerChange={(event) => controller.setDraftColor(event.currentTarget.value)}
          />
        </calcite-label>
      </div>
      <calcite-button slot='footer-end' appearance='outline' kind='neutral' onClick={() => controller.closeSaveDialog()}>
        Keep Editing
      </calcite-button>
      <calcite-button slot='footer-end' loading={route.savingRoute} onClick={() => controller.saveNewRoute()}>
        Save Route
      </calcite-button>
    </calcite-dialog>
  )
}