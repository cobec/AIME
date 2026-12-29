/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-button'
import '@esri/calcite-components/components/calcite-input-number'
import '@esri/calcite-components/components/calcite-input-text'
import '@esri/calcite-components/components/calcite-label'
import '@esri/calcite-components/components/calcite-panel'
import type { RouteDetailsView, WaypointField, WaypointRowAction } from '../../types/aime.types'
import { verticalSeparationLimits } from '../../utils/waypoints'
import WaypointTable from '../waypoint-table/waypoint-table'
import './route-details.css'

/** Callbacks for the interactive (in-page) panel. The pop-out window omits them and is read-only. */
export interface RouteDetailsActions {
  savingEdits: boolean
  onClose: () => void
  onPopOut: () => void
  onEditDetails: (field: 'departing' | 'arriving', value: string) => void
  onOpenColorPicker: () => void
  onEditCell: (index: number, field: WaypointField, text: string) => void
  onRowAction: (index: number, op: WaypointRowAction) => void
  onVerticalSeparation: (text: string) => void
  onCancelEdits: () => void
  onSaveEdits: () => void
}

interface Props {
  details: RouteDetailsView
  actions?: RouteDetailsActions
}

/** The selected, new, or edited route's attributes and waypoint table. */
export default function RouteDetails({ details, actions }: Props) {
  const { mode } = details
  const creating = mode === 'draw' || mode === 'draft'
  const editing = mode === 'edit' && !!actions

  return (
    <calcite-panel
      className='route-details'
      heading={details.heading}
      closable={!!actions}
      oncalcitePanelClose={(event) => {
        // The panel closes itself; keep it open until the route workflow decides.
        event.currentTarget.closed = false
        actions?.onClose()
      }}
    >
      {actions && (
        <calcite-action
          slot='header-actions-end'
          title='Open in new window'
          text='Open in new window'
          icon='launch-2'
          onClick={actions.onPopOut}
        />
      )}
      <div className='edit-form' hidden={creating}>
        <calcite-label>
          Route Name
          <calcite-input-text readOnly name='route-name' value={details.routeName} />
        </calcite-label>
        <calcite-label>
          Departing From
          <calcite-input-text
            readOnly={!editing}
            name='departing-from'
            value={details.departing}
            oncalciteInputTextInput={(event) => actions?.onEditDetails('departing', event.currentTarget.value)}
          />
        </calcite-label>
        <calcite-label>
          Arriving At
          <calcite-input-text
            readOnly={!editing}
            name='arriving-at'
            value={details.arriving}
            oncalciteInputTextInput={(event) => actions?.onEditDetails('arriving', event.currentTarget.value)}
          />
        </calcite-label>
        <calcite-label>
          Display Color
          <calcite-button
            alignment='start'
            appearance='transparent'
            kind='neutral'
            width='full'
            disabled={!editing}
            onClick={actions?.onOpenColorPicker}
          >
            {details.color}
          </calcite-button>
        </calcite-label>
      </div>
      {mode === 'draft' && details.hasVerticalPoints && (
        <calcite-label className='vertical-separation'>
          Climb/descent height
          <calcite-input-number
            name='vertical-separation'
            min={verticalSeparationLimits.min}
            max={verticalSeparationLimits.max}
            suffixText='ft'
            readOnly={!actions}
            value={String(details.verticalSeparationFt)}
            status={details.verticalSeparationError ? 'invalid' : 'idle'}
            validationMessage={details.verticalSeparationError}
            oncalciteInputNumberChange={(event) => actions?.onVerticalSeparation(event.currentTarget.value)}
          />
          <span className='vertical-separation-hint'>
            The 2nd and 2nd-to-last waypoints sit directly above the start and end for vertical takeoff and landing.
          </span>
        </calcite-label>
      )}
      <div className='waypoint-list'>
        <WaypointTable
          points={details.points}
          editable={details.tableEditable}
          emptyText={details.emptyText}
          invalidCells={details.invalidCells}
          onEditCell={actions?.onEditCell}
          onRowAction={actions?.onRowAction}
        />
      </div>
      {editing && (
        <div className='button-row'>
          <calcite-button width='full' appearance='outline-fill' onClick={actions.onCancelEdits}>Cancel Edits</calcite-button>
          <calcite-button width='full' loading={actions.savingEdits} onClick={actions.onSaveEdits}>Save Edits</calcite-button>
        </div>
      )}
    </calcite-panel>
  )
}