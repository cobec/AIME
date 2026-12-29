/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import { useState } from 'react'
import type { ReactNode } from 'react'
import '@esri/calcite-components/components/calcite-action'
import '@esri/calcite-components/components/calcite-action-bar'
import '@esri/calcite-components/components/calcite-action-group'
import '@esri/calcite-components/components/calcite-panel'
import '@esri/calcite-components/components/calcite-shell-panel'
import type { CalciteIconName } from '../../types/aime.types'
import './panel-section.css'
import './side-panel.css'

export interface SidePanelSection {
  id: string
  text: string
  icon: CalciteIconName
  description: string
  content: ReactNode
}

interface Props {
  /** Sections grouped as they appear in the action bar. */
  groups: readonly (readonly SidePanelSection[])[]
}

/**
 * The collapsible left panel. Each action bar button opens its section; clicking the
 * active button again (or closing the panel) collapses it. Sections stay mounted while
 * hidden so their state survives.
 */
export default function SidePanel({ groups }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const sections = groups.flat()
  const active = sections.find(({ id }) => id === activeId)

  return (
    <calcite-shell-panel slot='panel-start' className='side-panel' width='m' resizable collapsed={!active}>
      <calcite-action-bar slot='action-bar' expanded>
        {groups.map((group, index) => (
          <calcite-action-group key={index}>
            {group.map(({ id, text, icon }) => (
              <calcite-action
                key={id}
                text={text}
                textEnabled
                icon={icon}
                active={id === activeId}
                onClick={() => setActiveId((current) => current === id ? null : id)}
              />
            ))}
          </calcite-action-group>
        ))}
      </calcite-action-bar>
      <calcite-panel
        heading={active?.text ?? 'Map Contents'}
        description={active?.description ?? ''}
        closable
        closed={!active}
        oncalcitePanelClose={() => setActiveId(null)}
      >
        {sections.map(({ id, content }) => (
          <section key={id} className='panel-section' hidden={id !== activeId}>
            {content}
          </section>
        ))}
      </calcite-panel>
    </calcite-shell-panel>
  )
}