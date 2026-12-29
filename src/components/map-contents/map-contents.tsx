/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type MapView from '@arcgis/core/views/MapView.js'
import type SceneView from '@arcgis/core/views/SceneView.js'
import type { LayerInfo } from '@arcgis/core/legend/types.js'
import '@arcgis/map-components/components/arcgis-layer-list'
import '@arcgis/map-components/components/arcgis-legend'
import type { AimeLayers } from '../../services/map-layers.service'
import LayerFilter, { type FilterField } from '../layer-filter/layer-filter'
import './map-contents.css'

type LayerListElement = HTMLElementTagNameMap['arcgis-layer-list']
type ListItemCreatedFunction = NonNullable<LayerListElement['listItemCreatedFunction']>

/** Layer list titles that offer a filter panel, and the fields each can filter on. */
const filterFields = {
  'Class Airspace': [{ value: 'CLASS', label: 'Class' }],
  Airports: [{ value: 'SITE_TYPE_CODE', label: 'Type' }, { value: 'STATE_CODE', label: 'State' }],
  NAVAIDS: [{ value: 'CLASS_TXT', label: 'Class' }],
} as const satisfies Record<string, readonly FilterField[]>

type FilterTitle = keyof typeof filterFields

function isFilterTitle(title: unknown): title is FilterTitle {
  return typeof title === 'string' && Object.hasOwn(filterFields, title)
}

interface Props {
  layers: AimeLayers
  /** ID of the active view element, which the layer list and legends follow. */
  referenceElement: string
  getActiveView: () => MapView | SceneView
}

/** Layer list with per-layer legend, filter, and item details actions. */
export default function MapContents({ layers, referenceElement, getActiveView }: Props) {
  const layerList = useRef<LayerListElement>(null)
  // Filter panels are rendered by React into these containers, which the layer list displays.
  const [filterContainers] = useState(() => ({
    'Class Airspace': document.createElement('div'),
    Airports: document.createElement('div'),
    NAVAIDS: document.createElement('div'),
  } satisfies Record<FilterTitle, HTMLDivElement>))

  const createLayerLegend = useCallback((layer: NonNullable<LayerInfo['layer']>) => {
    const legend = document.createElement('arcgis-legend')
    legend.referenceElement = layerList.current?.referenceElement
    legend.layerInfos = [{ layer, title: layer.title ?? '' }]
    return legend
  }, [])

  const listItemCreatedFunction = useCallback<ListItemCreatedFunction>((event) => {
    const { item } = event
    if (!item.layer) return
    if ('url' in item.layer && item.layer.url != null) {
      item.actionsSections = [
        [
          { type: 'button', title: 'Legend', icon: 'legend', id: 'item-legend' },
          { type: 'button', title: 'Filter', icon: 'filter', id: 'item-filter' },
          { type: 'button', title: 'Item Details', icon: 'information', id: 'item-details' },
        ],
      ]
    }

    if (item.layer.type !== 'group' && item.layer.type !== 'subtype-sublayer') {
      item.panel = {
        icon: 'legend',
        content: createLayerLegend(item.layer),
        open: false,
      }
    }
  }, [createLayerLegend])

  return (
    <>
      <arcgis-layer-list
        ref={layerList}
        referenceElement={referenceElement}
        showFilter
        filterPlaceholder='Search layers'
        minFilterItems={1}
        visibilityAppearance='checkbox'
        listItemCreatedFunction={listItemCreatedFunction}
        onarcgisTriggerAction={({ detail: event }) => {
          const id = event.action.id
          if (id === 'item-details') {
            const { layer } = event.item
            if (layer && 'url' in layer && typeof layer.url === 'string') {
              window.open(layer.url)
            }
          } else if (id === 'item-legend') {
            if (!event.item.layer || event.item.layer.type === 'subtype-sublayer') return
            event.item.panel.content = createLayerLegend(event.item.layer)
            event.item.panel.icon = 'legend'
          } else if (id === 'item-filter') {
            event.item.panel.icon = 'filter'
            if (isFilterTitle(event.item.title)) {
              event.item.panel.content = filterContainers[event.item.title]
            }
          }
        }}
      />
      {createPortal(
        <LayerFilter layer={layers.classAirspaceLyr} fields={filterFields['Class Airspace']} getActiveView={getActiveView} />,
        filterContainers['Class Airspace'],
      )}
      {createPortal(
        <LayerFilter layer={layers.airportsLyr} fields={filterFields.Airports} getActiveView={getActiveView} />,
        filterContainers.Airports,
      )}
      {createPortal(
        <LayerFilter layer={layers.navaidsLyr} fields={filterFields.NAVAIDS} getActiveView={getActiveView} />,
        filterContainers.NAVAIDS,
      )}
    </>
  )
}