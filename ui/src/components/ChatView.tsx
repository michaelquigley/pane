import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { MessageBubble } from './MessageBubble'
import type { Message, ActiveToolCall } from '../types'

// one shared object, so the memoized streaming bubble compares equal when
// the view re-renders for an unrelated reason
const streamingPlaceholder: Message = { role: 'assistant', content: null }

// the composer's remembered open height: one size for every conversation, a
// preference kept in this browser only. the default is the box's height
// before it learned to close.
const heightKey = 'pane:composerHeight'
const defaultHeight = 173
const minHeight = 48

function readHeight(): number {
  try {
    const stored = Number(window.localStorage.getItem(heightKey))
    return Number.isFinite(stored) && stored >= minHeight ? stored : defaultHeight
  } catch {
    return defaultHeight
  }
}

function saveHeight(height: number) {
  try {
    window.localStorage.setItem(heightKey, String(Math.round(height)))
  } catch {
    // a browser that keeps nothing still works; the size is only a preference.
  }
}

const maxHeight = () => Math.round(window.innerHeight * 0.6)

const clampHeight = (height: number) => Math.min(Math.max(height, minHeight), maxHeight())

// focusShortcut puts the cursor in the composer, as the box's title says.
const focusShortcut = 'Ctrl+Space'

// isComposerFocus is ctrl+space, by physical key so it holds across layouts.
// some desktops keep it for switching input methods and never pass it on.
function isComposerFocus(event: globalThis.KeyboardEvent): boolean {
  return event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && event.code === 'Space'
}

// modalOpen is whether a modal (the system prompt editor) holds the page.
function modalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null
}

interface Props {
  messages: Message[]
  isStreaming: boolean
  streamingContent: string
  streamingThinking: string
  activeToolCalls: Map<number, ActiveToolCall>
  error: string | null
  appError: string | null
  canSend: boolean
  // why sending is unavailable, shown beside the composer: a signed-out
  // model, or an interrupted turn awaiting reconciliation.
  sendNotice?: string | null
  // resolves true once the chat request has started; the draft is kept on
  // any other outcome.
  onSend: (content: string) => Promise<boolean>
  preparing: boolean
  recovery?: ReactNode
  onApprove: (id: string) => void
  onDeny: (id: string) => void
  onAbort: () => void
  onToggleThinkingCollapsed: (messageIndex: number, collapsed: boolean) => void
}

export function ChatView({
  messages,
  isStreaming,
  streamingContent,
  streamingThinking,
  activeToolCalls,
  error,
  appError,
  canSend,
  sendNotice,
  onSend,
  preparing,
  recovery,
  onApprove,
  onDeny,
  onAbort,
  onToggleThinkingCollapsed,
}: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)
  const transcriptRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingContent, streamingThinking, activeToolCalls])

  // visible messages keep their index in the full messages array, so the
  // thinking-collapse toggle addresses the exact message a round committed
  const visibleMessages = messages
    .map((msg, index) => ({ msg, index }))
    .filter(({ msg }) => msg.role !== 'system' && msg.role !== 'tool')

  return (
    <div className="chat-view">
      <div className="messages-container" ref={transcriptRef}>
        <div className="messages">
          {visibleMessages.map(({ msg, index }, i) => (
            <MessageBubble
              key={index}
              message={msg}
              messageIndex={index}
              compact={shouldCompactMessage(msg, visibleMessages[i - 1]?.msg)}
              onToggleThinking={onToggleThinkingCollapsed}
            />
          ))}

          {isStreaming && (
            <MessageBubble
              message={streamingPlaceholder}
              isStreaming
              streamingContent={streamingContent}
              streamingThinking={streamingThinking}
              activeToolCalls={activeToolCalls}
              onApprove={onApprove}
              onDeny={onDeny}
            />
          )}

          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          {!isStreaming && recovery}

          <div ref={bottomRef} />
        </div>
      </div>

      {appError && <div className="app-notice">{appError}</div>}
      {sendNotice && <div className="app-notice">{sendNotice}</div>}

      <Composer
        isStreaming={isStreaming}
        preparing={preparing}
        canSend={canSend}
        messageCount={messages.length}
        transcriptRef={transcriptRef}
        onSend={onSend}
        onAbort={onAbort}
      />
    </div>
  )
}

interface ComposerProps {
  isStreaming: boolean
  preparing: boolean
  canSend: boolean
  // focus returns to the composer when a turn ends or the history changes
  messageCount: number
  // the scrolling transcript above, which keeps its place as the box resizes
  transcriptRef: RefObject<HTMLDivElement | null>
  onSend: (content: string) => Promise<boolean>
  onAbort: () => void
}

// the draft lives here, not in ChatView: a keystroke re-renders only the
// composer, never the transcript, whose markdown parse and code highlighting
// grow with the conversation. the draft survives conversation switches
// because ChatView is not keyed per conversation.
//
// the box follows mega's reply box. it is one line at rest, showing the start
// of any draft. it opens at the first character typed, and when focus enters
// it while it holds a draft; focus alone on an empty box leaves it at one
// line, so the focus pane returns after every turn never opens it. it closes
// when focus moves to another control, on a press outside the composer, and
// on a successful send. focus that goes nowhere (the window losing focus)
// leaves it open.
function Composer({ isStreaming, preparing, canSend, messageCount, transcriptRef, onSend, onAbort }: ComposerProps) {
  const [input, setInput] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [height, setHeight] = useState(readHeight)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)

  // open, the box takes the remembered height and grows with its content to
  // 60% of the viewport, then scrolls; it never covers the transcript.
  // closed, it is one line, scrolled to the start of the draft.
  //
  // the transcript keeps the line just above the composer where it was: its
  // scroll moves by exactly what its height lost or gained, so a reader at
  // the bottom stays at the bottom. the scroll is restored absolutely, not
  // adjusted, because measuring the box's content collapses it for a moment,
  // which can clamp the transcript's scroll before the box is sized again.
  const fit = useCallback(() => {
    const box = textareaRef.current
    if (!box) return
    const transcript = transcriptRef.current
    const scrollBefore = transcript?.scrollTop ?? 0
    const heightBefore = transcript?.clientHeight ?? 0
    if (!expanded) {
      box.style.height = ''
      box.scrollTop = 0
    } else {
      box.style.height = '0px'
      const content = box.scrollHeight + (box.offsetHeight - box.clientHeight)
      box.style.height = `${Math.min(Math.max(height, content), maxHeight())}px`
    }
    if (transcript) {
      transcript.scrollTop = scrollBefore + heightBefore - transcript.clientHeight
    }
  }, [expanded, height, transcriptRef])
  useLayoutEffect(fit, [fit, input])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])

  useEffect(() => {
    if (!isStreaming) {
      textareaRef.current?.focus()
    }
  }, [isStreaming, messageCount])

  // ctrl+space puts the cursor in the composer from anywhere on the page, as
  // in mega, and does nothing while a modal is open or with the cursor
  // already there. the key is taken either way, so a space never presses the
  // button that has the focus.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!isComposerFocus(event)) return
      event.preventDefault()
      const box = textareaRef.current
      if (box && box !== document.activeElement && !modalOpen()) {
        box.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // a press outside the composer closes it, including on the transcript,
  // which takes no focus and so produces no blur the composer could read.
  useEffect(() => {
    if (!expanded) return
    const outside = (event: PointerEvent) => {
      if (!areaRef.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [expanded])

  const handleFocus = () => {
    if (input !== '') setExpanded(true)
  }

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    const to = e.relatedTarget as Node | null
    if (to !== null && !areaRef.current?.contains(to)) setExpanded(false)
  }

  // ctrl+enter (cmd+enter on macOS) sends, as in mega. enter and
  // shift+enter fall through to the textarea and insert a newline, so a
  // draft is never sent by a stray enter.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void handleSend()
    }
  }

  const handleSend = async () => {
    // the draft stays until the request has actually started: a refused
    // send, a failed pre-send save, or a rejected request leaves the typed
    // text where the reader left it, and the box open.
    if (!input.trim() || isStreaming || preparing || !canSend) return
    const content = input
    if (await onSend(content)) {
      setInput(current => current === content ? '' : current)
      setExpanded(false)
    }
  }

  // the drag handle on the box's top edge sets its remembered height; up
  // makes it taller. it keeps focus where it is, so a drag never closes it.
  const handleDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const startY = e.clientY
    const startHeight = textareaRef.current?.offsetHeight ?? height
    const target = e.currentTarget
    target.setPointerCapture?.(e.pointerId)
    let latest = startHeight
    const move = (m: PointerEvent) => {
      latest = clampHeight(startHeight + startY - m.clientY)
      setHeight(latest)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      saveHeight(latest)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }

  const handleDragKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowUp' ? 16 : e.key === 'ArrowDown' ? -16 : 0
    if (!step) return
    e.preventDefault()
    const next = clampHeight((textareaRef.current?.offsetHeight ?? height) + step)
    setHeight(next)
    saveHeight(next)
  }

  return (
    <div
      className={`input-area${expanded ? ' expanded' : ''}`}
      ref={areaRef}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <div className="composer-box">
        {expanded && (
          <div
            className="drag-handle"
            role="separator"
            aria-orientation="horizontal"
            aria-label="resize the message box"
            title="drag to resize the message box"
            tabIndex={0}
            onPointerDown={handleDragStart}
            onKeyDown={handleDragKey}
          />
        )}
        <textarea
          ref={textareaRef}
          className="chat-input"
          value={input}
          onChange={e => {
            setInput(e.target.value)
            if (e.target.value !== '') setExpanded(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Message (Ctrl+Enter to send)"
          title={`${focusShortcut} puts the cursor here from anywhere on the page, and Ctrl+Enter sends`}
          aria-keyshortcuts="Control+Space"
          rows={1}
          disabled={isStreaming || preparing}
        />
      </div>
      {isStreaming ? (
        <button className="send-btn" onClick={onAbort}>Stop</button>
      ) : (
        <button
          className="send-btn"
          onClick={handleSend}
          disabled={!input.trim() || !canSend || preparing}
        >
          Send
        </button>
      )}
    </div>
  )
}

function shouldCompactMessage(message: Message, previous?: Message): boolean {
  return isToolOnlyAssistantMessage(message) && (
    !previous || isToolOnlyAssistantMessage(previous) || previous.role === 'assistant'
  )
}

function isToolOnlyAssistantMessage(message: Message): boolean {
  return message.role === 'assistant'
    && !message.content
    && !!message.tool_calls?.length
}
