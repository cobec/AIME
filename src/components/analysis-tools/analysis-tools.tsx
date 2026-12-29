/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import '@esri/calcite-components/components/calcite-icon'
import '@esri/calcite-components/components/calcite-list'
import '@esri/calcite-components/components/calcite-list-item'
import './analysis-tools.css'

interface Props {
  onCrossSection: () => void
}

/** The analysis tools list (airspace cross-section). */
export default function AnalysisTools({ onCrossSection }: Props) {
  return (
    <calcite-list className='analysis-tools' label='Analysis tools' selectionMode='none'>
      <calcite-list-item
        label='Airspace cross-section'
        description='Draw a window through the airspace in 3D and export the intersecting flights to Excel.'
        onClick={onCrossSection}
      >
        <calcite-icon slot='content-start' icon='slice' scale='m' />
        <calcite-icon slot='content-end' icon='chevron-right' scale='s' />
      </calcite-list-item>
    </calcite-list>
  )
}