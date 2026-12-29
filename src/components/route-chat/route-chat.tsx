import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  proposalHistoryText, requestRouteProposal, type ProposedWaypoint, type RouteChatMessage,
} from '../../services/ibex-route-chat.service'
import { errorMessage } from '../../utils/error-message'
import './route-chat.css'

interface Props {
  canApply: boolean
  applyHint: string
  onApply: (waypoints: ProposedWaypoint[]) => Promise<boolean>
}

type DisplayMessage = RouteChatMessage & { lookups?: string[] }

export default function RouteChat({ canApply, applyHint, onApply }: Props) {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<DisplayMessage[]>([])
  const [proposal, setProposal] = useState<ProposedWaypoint[] | null>(null)
  const [pending, setPending] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const history = useRef<RouteChatMessage[]>([])
  const request = useRef<AbortController | null>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const transcript = useRef<HTMLDivElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  // Match the Ibex composer: grow with the prompt, with a fallback for older browsers.
  useLayoutEffect(() => {
    const textarea = composer.current
    if (!textarea || CSS.supports('field-sizing: content')) return
    textarea.style.height = 'auto'
    textarea.style.height = `${textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight}px`
  }, [input])

  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight
  }, [messages])

  async function send() {
    const content = input.trim()
    if (!content || request.current || applying) return

    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setInput('')
    setProposal(null)
    setError('')
    setStatus('')
    const userMessage: RouteChatMessage = { sender: 'user', content }
    setMessages((previous) => [...previous, userMessage])

    try {
      const result = await requestRouteProposal(content, history.current, controller.signal)
      history.current = [...history.current, userMessage, { sender: 'assistant', content: proposalHistoryText(result) }]
      setMessages((previous) => [...previous, { sender: 'assistant', content: result.message, lookups: result.lookups }])
      setProposal(result.waypoints)
    } catch (failure) {
      if (!controller.signal.aborted) {
        // The failed turn isn't in the history, so drop it from the transcript and let the user resend it.
        setMessages((previous) => previous.at(-1) === userMessage ? previous.slice(0, -1) : previous)
        setError(errorMessage(failure))
        setInput((current) => current || content)
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  async function apply() {
    if (!canApply || !proposal || applying || pending) return
    setApplying(true)
    setError('')
    try {
      if (await onApply(proposal)) {
        setProposal(null)
        setStatus('Draft added to the map. Review it in Route Details before saving.')
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setApplying(false)
    }
  }

  return (
    <calcite-block expandable heading='Ibex Route Assistant' description='Draft a route from your instructions.' iconStart='speech-bubble'>
      <div className='route-chat'>
        <p>Name airports, vertiports, fixes, NAVAIDs, or AAM fixes, or give coordinates in decimal degrees. Ibex can look these up on the map and list obstacles from the Obstacles layer along the route. Review the draft, altitude, and airspace before saving. Ibex does not check flight safety.</p>
        <div className='route-chat-transcript' ref={transcript} role='log' aria-label='Ibex route conversation' hidden={!messages.length}>
          {messages.map(({ sender, content, lookups }, index) => (
            <div key={index}>
              <p><strong>{sender === 'user' ? 'You' : 'Ibex'}:</strong> {content}</p>
              {!!lookups?.length && (
                <ul className='route-chat-lookups' aria-label='Map lookups'>
                  {lookups.map((lookup, lookupIndex) => <li key={lookupIndex}>{lookup}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
        {proposal && (
          <div className='route-chat-proposal'>
            <strong>Proposed waypoints (latitude, longitude)</strong>
            <ol>
              {proposal.map(({ latitude, longitude }, index) => <li key={index}>{latitude}, {longitude}</li>)}
            </ol>
            <calcite-button disabled={!canApply || applying} loading={applying} onClick={() => void apply()}>
              Apply as draft
            </calcite-button>
            {!canApply && <p>{applyHint}</p>}
          </div>
        )}
        {error && <p role='alert'>{error}</p>}
        <p role='status' hidden={!pending && !status}>{pending ? 'Ibex is working on your route…' : status}</p>
        <form className='route-chat-composer' onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}>
          <textarea
            ref={composer}
            rows={1}
            aria-label='Route instructions'
            placeholder='Describe the route…'
            value={input}
            onChange={(event) => setInput(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <button type='submit' disabled={!input.trim() || pending || applying}>Send</button>
        </form>
      </div>
    </calcite-block>
  )
}
