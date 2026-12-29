/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useState } from 'react'
import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-dropdown'
import '@esri/calcite-components/components/calcite-dropdown-group'
import '@esri/calcite-components/components/calcite-dropdown-item'
import type { InvalidCell, WaypointField, WaypointRow, WaypointRowAction } from '../../types/aime.types'
import { invalidCellKey, isRowActionDisabled, waypointCellText, waypointRowActions } from '../../utils/waypoints'
import './waypoint-table.css'

const fields: readonly WaypointField[] = ['lon', 'lat', 'alt', 'ref']

interface Props {
  points: readonly WaypointRow[]
  editable: boolean
  emptyText: string
  invalidCells: Readonly<Record<string, InvalidCell>>
  onEditCell?: (index: number, field: WaypointField, text: string) => void
  onRowAction?: (index: number, op: WaypointRowAction) => void
}

interface CellProps {
  text: string
  editable: boolean
  invalid?: InvalidCell
  label: string
  onEdit: (text: string) => void
}

/**
 * One editable waypoint value. While focused it keeps the typed text locally, so map
 * updates don't overwrite what the user is typing.
 */
function WaypointCell({ text, editable, invalid, label, onEdit }: CellProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = invalid?.text ?? text

  return (
    <td className={invalid ? 'invalid' : undefined} title={invalid?.message}>
      {editable ? (
        <input
          className='waypoint-input'
          aria-label={label}
          value={draft ?? shown}
          onFocus={() => setDraft(shown)}
          onBlur={() => setDraft(null)}
          onChange={(event) => {
            setDraft(event.target.value)
            onEdit(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
        />
      ) : shown}
    </td>
  )
}

/** The route's waypoints: longitude, latitude, altitude (feet), and reference ID. */
export default function WaypointTable({ points, editable, emptyText, invalidCells, onEditCell, onRowAction }: Props) {
  const canEdit = editable && !!onEditCell

  return (
    <table className={`waypoint-table${canEdit ? ' editable' : ''}`}>
      <thead>
        <tr>
          <th>#</th>
          <th>Lon</th>
          <th>Lat</th>
          <th>Alt (ft)</th>
          <th>Ref ID</th>
          <th className='row-actions'><span className='visually-hidden'>Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {points.length ? points.map((point, index) => (
          <tr key={index}>
            <td>{index + 1}</td>
            {fields.map((field) => (
              <WaypointCell
                key={field}
                text={waypointCellText(point, field)}
                editable={canEdit}
                invalid={invalidCells[invalidCellKey(index, field)]}
                label={`Waypoint ${index + 1} ${field}`}
                onEdit={(text) => onEditCell?.(index, field, text)}
              />
            ))}
            <td className='row-actions'>
              {canEdit && onRowAction && (
                <calcite-dropdown overlayPositioning='fixed' placement='bottom-end' scale='s'>
                  <calcite-action slot='trigger' icon='ellipsis' text={`Waypoint ${index + 1} actions`} scale='s' />
                  <calcite-dropdown-group selectionMode='none'>
                    {waypointRowActions.map(({ op, text, icon }) => {
                      const disabled = isRowActionDisabled(op, index, points.length)
                      return (
                        <calcite-dropdown-item
                          key={op}
                          iconStart={icon}
                          disabled={disabled}
                          onClick={() => {
                            if (!disabled) onRowAction(index, op)
                          }}
                        >
                          {text}
                        </calcite-dropdown-item>
                      )
                    })}
                  </calcite-dropdown-group>
                </calcite-dropdown>
              )}
            </td>
          </tr>
        )) : (
          <tr>
            <td colSpan={6} className='empty'>{emptyText}</td>
          </tr>
        )}
      </tbody>
    </table>
  )
}