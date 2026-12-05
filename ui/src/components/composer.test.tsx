// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ChatView } from './ChatView'
import type { ActiveToolCall } from '../types'

// jsdom has no layout. offsetHeight reads back the inline height the
// composer set, so the drag handle's steps have something to step from.
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return parseFloat(this.style.height) || 0
    },
  })
})

afterAll(() => {
  if (offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight)
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const noToolCalls = new Map<number, ActiveToolCall>()

function mount() {
  const onSend = vi.fn(async () => true)
  render(
    <>
      <button>elsewhere</button>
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
    </>
  )
  const composer = screen.getByPlaceholderText('Message (Ctrl+Enter to send)') as HTMLTextAreaElement
  const elsewhere = screen.getByRole('button', { name: 'elsewhere' })
  return { onSend, composer, elsewhere }
}

const area = () => document.querySelector('.input-area') as HTMLDivElement
const isOpen = () => area().classList.contains('expanded')
const handle = () => screen.queryByRole('separator', { name: 'resize the message box' })

describe('composer keys', () => {
  it.each([
    ['enter', {}],
    ['shift+enter', { shiftKey: true }],
  ])('%s leaves the newline to the textarea and sends nothing', (_name, modifiers) => {
    const { onSend, composer } = mount()
    fireEvent.change(composer, { target: { value: 'draft' } })
    const allowed = fireEvent.keyDown(composer, { key: 'Enter', ...modifiers })
    expect(allowed).toBe(true)
    expect(onSend).not.toHaveBeenCalled()
  })

  it.each([
    ['ctrl+enter', { ctrlKey: true }],
    ['cmd+enter', { metaKey: true }],
  ])('%s sends the draft', (_name, modifiers) => {
    const { onSend, composer } = mount()
    fireEvent.change(composer, { target: { value: 'draft' } })
    const allowed = fireEvent.keyDown(composer, { key: 'Enter', ...modifiers })
    expect(allowed).toBe(false)
    expect(onSend).toHaveBeenCalledWith('draft')
  })

  it('ctrl+space puts the cursor in the composer from anywhere on the page', () => {
    const { composer, elsewhere } = mount()
    elsewhere.focus()
    const allowed = fireEvent.keyDown(window, { key: ' ', code: 'Space', ctrlKey: true })
    expect(allowed).toBe(false)
    expect(document.activeElement).toBe(composer)
  })

  it('ctrl+space leaves focus alone while a modal is open, and still takes the key', () => {
    const { elsewhere } = mount()
    const modal = document.createElement('div')
    modal.setAttribute('aria-modal', 'true')
    document.body.appendChild(modal)
    elsewhere.focus()
    const allowed = fireEvent.keyDown(window, { key: ' ', code: 'Space', ctrlKey: true })
    expect(allowed).toBe(false)
    expect(document.activeElement).toBe(elsewhere)
    modal.remove()
  })
})

describe('composer size', () => {
  it('rests at one line, and focus alone on an empty box leaves it there', () => {
    const { composer } = mount()
    composer.focus()
    expect(isOpen()).toBe(false)
    expect(handle()).toBeNull()
    expect(composer.style.height).toBe('')
  })

  it('opens to the remembered height at the first character typed', () => {
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'd' } })
    expect(isOpen()).toBe(true)
    expect(handle()).not.toBeNull()
    expect(composer.style.height).toBe('173px')
  })

  it('opens to a height remembered from an earlier drag', () => {
    localStorage.setItem('pane:composerHeight', '240')
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'd' } })
    expect(composer.style.height).toBe('240px')
  })

  it('closes when focus moves to another control, and reopens when focus returns to a draft', () => {
    const { composer, elsewhere } = mount()
    composer.focus()
    fireEvent.change(composer, { target: { value: 'draft' } })
    act(() => elsewhere.focus())
    expect(isOpen()).toBe(false)
    expect(composer.style.height).toBe('')
    expect(composer.value).toBe('draft')
    act(() => composer.focus())
    expect(isOpen()).toBe(true)
  })

  it('stays open when focus goes nowhere, such as the window losing focus', () => {
    const { composer } = mount()
    composer.focus()
    fireEvent.change(composer, { target: { value: 'draft' } })
    fireEvent.blur(composer, { relatedTarget: null })
    expect(isOpen()).toBe(true)
  })

  it('closes on a press outside the composer, not on one inside it', () => {
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'draft' } })
    fireEvent.pointerDown(composer)
    expect(isOpen()).toBe(true)
    fireEvent.pointerDown(document.querySelector('.messages-container') as Element)
    expect(isOpen()).toBe(false)
  })

  it('closes on a successful send', async () => {
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'draft' } })
    fireEvent.keyDown(composer, { key: 'Enter', ctrlKey: true })
    await vi.waitFor(() => expect(composer.value).toBe(''))
    expect(isOpen()).toBe(false)
  })

  it('the drag handle steps the height by keyboard and remembers it', () => {
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'draft' } })
    fireEvent.keyDown(handle()!, { key: 'ArrowUp' })
    expect(composer.style.height).toBe('189px')
    expect(localStorage.getItem('pane:composerHeight')).toBe('189')
    fireEvent.keyDown(handle()!, { key: 'ArrowDown' })
    fireEvent.keyDown(handle()!, { key: 'ArrowDown' })
    expect(composer.style.height).toBe('157px')
  })

  it('never opens past 60% of the viewport', () => {
    localStorage.setItem('pane:composerHeight', String(window.innerHeight))
    const { composer } = mount()
    fireEvent.change(composer, { target: { value: 'd' } })
    expect(composer.style.height).toBe(`${Math.round(window.innerHeight * 0.6)}px`)
  })
})
