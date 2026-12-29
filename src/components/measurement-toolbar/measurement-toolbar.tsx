/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-action-bar'
import type { MeasurementTool } from '../../hooks/use-measurement'
import './measurement-toolbar.css'

interface Props {
  activeTool?: MeasurementTool
  onSelect: (tool?: MeasurementTool) => void
}

/** Distance, area, and clear measurement buttons shown in a view's top-right corner. */
export default function MeasurementToolbar({ activeTool, onSelect }: Props) {
  return (
    <calcite-action-bar slot='top-right' className='measurement-toolbar' expandToggleDisabled layout='horizontal'>
      <calcite-action
        icon='measure-line'
        text='Distance Measurements'
        active={activeTool === 'distance'}
        onClick={() => onSelect('distance')}
      />
      <calcite-action
        icon='measure-area'
        text='Area Measurements'
        active={activeTool === 'area'}
        onClick={() => onSelect('area')}
      />
      <calcite-action icon='trash' text='Clear Measurements' onClick={() => onSelect()} />
    </calcite-action-bar>
  )
}