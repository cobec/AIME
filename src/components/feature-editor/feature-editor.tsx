/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js'
import '@arcgis/map-components/components/arcgis-editor'
import '@esri/calcite-components/components/calcite-block'
import '@esri/calcite-components/components/calcite-button'
import '../side-panel/panel-section.css'

interface Props {
  buttonText: string
  /** The layer this editor creates features in. */
  layer: FeatureLayer
  /** Another editable layer in the map that this editor must leave alone. */
  disabledLayer: FeatureLayer
  tips: ReactNode
  onOpen: () => void
}

/** A "Create ..." button that reveals an ArcGIS editor for one layer, plus usage tips. */
export default function FeatureEditor({ buttonText, layer, disabledLayer, tips, onOpen }: Props) {
  const editor = useRef<HTMLElementTagNameMap['arcgis-editor']>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!editor.current) return
    Object.assign(editor.current, {
      layerInfos: [
        { layer: disabledLayer, enabled: false },
        { layer, enabled: true, attachmentsOnCreateEnabled: false, attachmentsOnUpdateEnabled: false },
      ],
      tooltipOptions: { enabled: true, visibleElements: { elevation: false } },
    })
  }, [layer, disabledLayer])

  return (
    <>
      <div className='section-intro'>
        <calcite-button
          iconStart='pin-plus'
          width='full'
          onClick={() => {
            setOpen(true)
            onOpen()
          }}
        >
          {buttonText}
        </calcite-button>
      </div>
      <arcgis-editor ref={editor} referenceElement='view-div' hideSettingsMenu hidden={!open} />
      <calcite-block heading='Editor tips' iconStart='lightbulb' expandable>
        <ul className='tips-list'>{tips}</ul>
      </calcite-block>
    </>
  )
}