/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import '@esri/calcite-components/components/calcite-button'
import '@esri/calcite-components/components/calcite-color-picker'
import './route-color-picker.css'

interface Props {
  open: boolean
  value: string
  onChange: (value: unknown) => void
  onConfirm: () => void
}

/** Floating color picker for changing an edited route's display color. */
export default function RouteColorPicker({ open, value, onChange, onConfirm }: Props) {
  return (
    <div className={`route-color-picker${open ? ' open' : ''}`}>
      <calcite-color-picker
        value={value || null}
        oncalciteColorPickerChange={(event) => onChange(event.currentTarget.value)}
      />
      <calcite-button onClick={onConfirm}>Confirm Color</calcite-button>
    </div>
  )
}