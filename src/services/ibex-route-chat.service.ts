import { getPortalToken } from './auth.service'

export interface RouteChatMessage {
  sender: 'user' | 'assistant'
  content: string
}

export interface ProposedWaypoint {
  longitude: number
  latitude: number
}

export interface RouteProposal {
  message: string
  waypoints: ProposedWaypoint[] | null
  /** Map layer lookups the assistant ran for this reply. */
  lookups: string[]
}

/** Matches the AIME server's limits so a long conversation keeps working by dropping its oldest turns. */
const maxMessages = 20
const maxMessageLength = 4000

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

/** Keeps the newest alternating user/assistant turns that fit, always starting with a user message. */
function trimHistory(messages: RouteChatMessage[]) {
  const trimmed = messages.slice(-maxMessages)
  return trimmed[0]?.sender === 'assistant' ? trimmed.slice(1) : trimmed
}

/** Text the model sees for its earlier proposals, so follow-up requests can refer to them. */
export function proposalHistoryText({ message, waypoints }: Pick<RouteProposal, 'message' | 'waypoints'>) {
  const text = waypoints
    ? `${message}\n\nProposed waypoints (longitude, latitude): ${waypoints.map(({ longitude, latitude }) => `(${longitude}, ${latitude})`).join(', ')}`
    : message
  return text.slice(0, maxMessageLength)
}

export async function requestRouteProposal(
  instructions: string,
  history: RouteChatMessage[],
  signal: AbortSignal,
): Promise<RouteProposal> {
  if (instructions.length > maxMessageLength) {
    throw new Error(`Keep route instructions under ${maxMessageLength} characters.`)
  }
  const token = await getPortalToken()
  const response = await fetch('/api/route-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages: trimHistory([...history, { sender: 'user', content: instructions }]) }),
    signal,
  })

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(isRecord(body) && typeof body.error === 'string'
      ? body.error
      : `The route assistant is unavailable (HTTP ${response.status}).`)
  }
  if (!isRecord(body) || typeof body.message !== 'string' || !(body.waypoints === null || Array.isArray(body.waypoints))) {
    throw new Error('The route assistant returned an invalid reply.')
  }
  const waypoints = body.waypoints?.map((point: unknown) => {
    if (!isRecord(point) || typeof point.longitude !== 'number' || typeof point.latitude !== 'number') {
      throw new Error('The route assistant returned invalid waypoints.')
    }
    return { longitude: point.longitude, latitude: point.latitude }
  }) ?? null
  const lookups = Array.isArray(body.lookups)
    ? body.lookups.filter((lookup: unknown): lookup is string => typeof lookup === 'string')
    : []
  return { message: body.message, waypoints, lookups }
}
