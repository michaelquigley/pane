# CHANGELOG

## Unreleased

CHANGE: the composer now sends on ctrl+enter (cmd+enter on macOS), matching mega. enter and shift+enter both insert a newline, so a stray enter no longer sends a half-written prompt. the placeholder names the shortcut.

CHANGE: the composer no longer grows until it covers the conversation. it rests at one line and opens when you type, or when focus returns to a draft, to a height you set by dragging its top edge (remembered in this browser). it grows with long text to 60% of the window, then scrolls. it closes when you click or tab away, keeping the draft. ctrl+space puts the cursor in it from anywhere on the page. all of this matches mega's reply box.

## v0.1.2

FIX: typing in the composer no longer slows down as a conversation grows. every keystroke used to re-render the whole transcript, re-parsing each message's markdown and re-highlighting every code block; the draft now lives in its own composer component, and committed messages re-render only when they change. streaming benefits too: each delta re-renders only the in-progress reply instead of the full history.

## v0.1.1

FEATURE: pane can now bind model aliases to explicit OpenAI-compatible connections. each registry entry can select its own endpoint, upstream model id, bearer key, context window, and output limit, while omitted endpoint and key values inherit the top-level connection. the configured aliases are the complete model list, chat rejects unknown aliases before streaming, and usage remains attached to the alias selected for that turn. configurations without a registry keep the original single-endpoint discovery behavior.

FEATURE: conversations now live on disk rather than in the browser. the record is one JSON file per conversation under a configurable `data_dir` (default `~/.local/share/pane`, XDG-aware), written by the binary and served through a new `/api/sessions` surface, so a profile wipe, a reimage, or a switch of browsers no longer takes the work with it. the browser keeps a working copy of the record plus its own view state, and `/api/chat` is unchanged — it still carries the full history on every request. a data directory that cannot be written fails startup rather than serving an empty rail that pretends to remember; an ephemeral container that wants the record to outlive itself points `data_dir` at a mounted volume. conversations already sitting in a browser's localStorage are not imported — export them as markdown from the profile that holds them.

CHANGE: the conversation rail orders by last activity instead of insertion order, so replying to an older conversation brings it to the top. opening or reloading a conversation is not activity: a mere selection never re-stamps it.

CHANGE: **the rail's "clear all data" button is removed**. bulk-wiping the estate is now a file operation — stop pane and delete the data directory — and per-browser state (the active selection and chat preferences) leaves a profile only with a browser-data clear.

CHANGE: the header is replaced by the family's toolbar — a 2.6rem bar over the rail and chat, its controls as a centered glyph cluster (new conversation, conversations, export, model, system prompt, tools wearing its count badge), the context meter as the bar's right-hand signal, and the system prompt in a modal opened from the bar. the rail and the tool panel anchor to the bar's rendered height, so a wrapped bar on a narrow window never obscures them.

FEATURE: pane now tracks exact context usage reported by the upstream and shows a compact percentage beside the model selector, with cool, warm, and hot bands as the configured window fills. each round's raw prompt, completion, and total token counts pass through a dedicated `usage` SSE event and ride with the conversation record. operators provide per-model context windows and an optional default in `pane.yaml`; `include_usage: false` is the escape hatch for endpoints that reject OpenAI's `stream_options` request field.

FEATURE: Model thinking is now streamed and displayed. assistant messages that carry reasoning render a quiet thinking block above their content — live while the turn streams, resting expanded at turn end, collapsible by the reader with the collapsed state persisting per message across reloads. the upstream stream reader tolerates both known reasoning field spellings (`reasoning` and `reasoning_content`), so any OpenAI-compatible backend that streams reasoning under either gets the display. in a tool loop, each round's block sits above the tool calls that round motivated. thinking is display-only by design: it is never returned to the model, and a response with no reasoning tokens renders exactly as before. markdown export skips it.

FIX: pane no longer rejects post-tool-turn chat requests when an assistant tool-call message has explicit null content. `dd v1.0.3` and the field-level `+nullable` contract preserve the valid OpenAI message shape while keeping request binding in `dd`.

FEATURE: `max_tokens` (per model id) and `default_max_tokens` set the completion token cap the backend sends upstream. a model with neither sends no cap, so the backend's own output budget applies. thinking models spend their output budget on reasoning before any answer is produced, so a small budget ends the turn empty: a stream that completes with no content and no tool call now surfaces as an `empty_response` error that names the token-limit cause, and the empty round is not committed, so the history stays clean.

FEATURE: conversations can be renamed from the rail. a pencil on a row swaps the title for an inline editor — enter commits, escape or blur cancels — and an empty title means no explicit title, so the title derived from the first user message applies again. a rename is not activity: it does not re-stamp the conversation's last activity, so the row keeps its place in the rail.

## v0.1.0

Initial release.
