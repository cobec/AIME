/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import '@esri/calcite-components/components/calcite-menu'
import '@esri/calcite-components/components/calcite-menu-item'
import '@esri/calcite-components/components/calcite-navigation'
import '@esri/calcite-components/components/calcite-navigation-logo'
import '@esri/calcite-components/components/calcite-navigation-user'
import type { PortalUser } from '../../services/auth.service'

export interface AppHeaderLink {
  text: string
  /** App route path (e.g. `/routes`); items without one are placeholders. */
  to?: string
}

interface Props {
  links: readonly AppHeaderLink[]
  user?: PortalUser | null
}

const logoUrl = `${import.meta.env.BASE_URL}media/air_mobility.png`

/** The AIME navigation bar: Cobec logo, tools menu, and the signed-in user. */
export default function AppHeader({ links, user }: Props) {
  const navigate = useNavigate()

  const followLink = (event: MouseEvent, to: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    navigate(to)
  }

  return (
    <calcite-navigation slot='header'>
      <calcite-navigation-logo
        slot='logo'
        href='https://www.cobec.com/aam'
        target='_blank'
        thumbnail={logoUrl}
        heading='AAM Integration Mapping and Evaluation'
        description='powered by Cobec Consulting Inc.'
      />
      <calcite-menu slot='content-end' label='AIME Tools Menu'>
        {links.map(({ text, to }) => (
          <calcite-menu-item
            key={text}
            text={text}
            label={text}
            href={to ? `${import.meta.env.BASE_URL}${to.replace(/^\//, '')}` : undefined}
            onClick={to ? (event) => followLink(event, to) : undefined}
          />
        ))}
      </calcite-menu>
      <calcite-navigation-user
        slot='user'
        username={user?.username ?? ''}
        fullName={user?.fullName ?? ''}
        thumbnail={user?.thumbnailUrl}
      />
    </calcite-navigation>
  )
}
