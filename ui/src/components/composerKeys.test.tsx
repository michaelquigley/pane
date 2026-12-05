// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ChatView } from './ChatView'
import type { ActiveToolCall } from '../types'

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
})

afterEach(cleanup)

const noToolCalls = new Map<number, ActiveToolCall>()

function mount() {
  const onSend = vi.fn(async () => true)
  render(
    <ChatView
      messages={[]}
      isStreaming={false}
      streamingContent=""
      streamingThinking=""
      activeToolCalls={noToolCalls}
      error={null}
      appError={null}
      canSend
      onSend={onSend}
      preparing={false}
      onApprove={() => {}}
      onDeny={() => {}}
      onAbort={() => {}}
      onToggleThinkingCollapsed={() => {}}
    />
  )
  const composer = screen.getByPlaceholderText('Message (Ctrl+Enter to send)') as HTMLTextAreaElement
  fireEvent.change(composer, { target: { value: 'draft' } })
  return { onSend, composer }
}

describe('composer keys', () => {
  it.each([
    ['enter', {}],
    ['shift+enter', { shiftKey: true }],
  ])('%s leaves the newline to the textarea and sends nothing', (_name, modifiers) => {
    const { onSend, composer } = mount()
    const allowed = fireEvent.keyDown(composer, { key: 'Enter', ...modifiers })
    expect(allowed).toBe(true)
    expect(onSend).not.toHaveBeenCalled()
  })

  it.each([
    ['ctrl+enter', { ctrlKey: true }],
    ['cmd+enter', { metaKey: true }],
  ])('%s sends the draft', (_name, modifiers) => {
    const { onSend, composer } = mount()
    const allowed = fireEvent.keyDown(composer, { key: 'Enter', ...modifiers })
    expect(allowed).toBe(false)
    expect(onSend).toHaveBeenCalledWith('draft')
  })
})
