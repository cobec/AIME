/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useRef, useState } from 'react'
import type FeatureLayer from '@arcgis/core/layers/FeatureLayer.js'
import uniqueValues from '@arcgis/core/smartMapping/statistics/uniqueValues.js'
import type MapView from '@arcgis/core/views/MapView.js'
import type SceneView from '@arcgis/core/views/SceneView.js'
import '@esri/calcite-components/components/calcite-combobox'
import '@esri/calcite-components/components/calcite-combobox-item'
import '@esri/calcite-components/components/calcite-label'
import '@esri/calcite-components/components/calcite-switch'
import './layer-filter.css'

export interface FilterField {
  value: string
  label: string
}

interface Props {
  layer: FeatureLayer
  fields: readonly FilterField[]
  getActiveView: () => MapView | SceneView
}

function firstValue(value: string | string[] | undefined) {
  return [value].flat()[0]
}

/** Filters a layer's features by the values of one field. The switch turns the filter on. */
export default function LayerFilter({ layer, fields, getActiveView }: Props) {
  const fieldSelect = useRef<HTMLElementTagNameMap['calcite-combobox']>(null)
  const valueSelect = useRef<HTMLElementTagNameMap['calcite-combobox']>(null)
  const toggle = useRef<HTMLElementTagNameMap['calcite-switch']>(null)
  const [values, setValues] = useState<string[]>([])

  async function applyFilter(selectedValues = [valueSelect.current?.value].flat()) {
    const field = firstValue(fieldSelect.current?.value)
    const filterValues = selectedValues.filter((value) => value !== '' && value != null)
    const where = toggle.current?.checked && field && filterValues.length
      ? `${field} IN (${filterValues.map((value) => `'${String(value).replaceAll("'", "''")}'`).join(',')})`
      : '1=1'
    try {
      const layerView = await getActiveView().whenLayerView(layer)
      layerView.filter = { where }
    } catch (error) {
      console.error(`Could not filter ${layer.title}:`, error)
    }
  }

  async function changeField() {
    const field = firstValue(fieldSelect.current?.value)
    setValues([])
    await applyFilter([])
    if (!field) {
      return
    }
    try {
      const { uniqueValueInfos } = await uniqueValues({ layer, field })
      if (field !== firstValue(fieldSelect.current?.value)) {
        return
      }
      setValues(uniqueValueInfos.map(({ value }) => value).filter((value) => value != null).sort().map(String))
    } catch (error) {
      console.error(`Could not load filter values for ${layer.title}:`, error)
    }
  }

  return (
    <>
      <calcite-combobox
        ref={fieldSelect}
        className='filter-field-dropdown'
        scale='s'
        label='Filter field'
        placeholder='Select a field'
        selectionMode='single'
        maxItems={3}
        oncalciteComboboxChange={changeField}
      >
        {fields.map(({ value, label }) => (
          <calcite-combobox-item key={value} value={value} label={label} heading={label} />
        ))}
      </calcite-combobox>
      <calcite-combobox
        ref={valueSelect}
        scale='s'
        label='Filter value'
        placeholder='Filter Value'
        maxItems={3}
        oncalciteComboboxChange={() => applyFilter()}
      >
        {values.map((value) => (
          <calcite-combobox-item key={value} value={value} label={value} heading={value} />
        ))}
      </calcite-combobox>
      <calcite-label layout='inline'>
        <calcite-switch ref={toggle} className='filter-switch' oncalciteSwitchChange={() => applyFilter()} />
      </calcite-label>
    </>
  )
}