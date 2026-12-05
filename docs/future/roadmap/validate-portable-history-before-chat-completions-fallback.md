---
title: validate portable history before chat-completions fallback
state: inbox
created: 2026-12-05
tags: [defect]
source: terminus
log: docs/journal/2026-12-05.md
---

When the chat-completions adapter drops a subscription continuation from an assistant message (`chatWireMessage.MarshalDd` in `internal/llm/client.go`), it sends the remaining tool calls upstream without checking them. Before sending, check that each such call has a non-empty id and name and JSON-object arguments, reusing the `objectArguments` rule from `internal/llm/codex/requestBuilder.go`. Fail the request before any provider activity if a call doesn't pass. Leave the stored continuation unchanged. Add a test with a continuation-bearing assistant whose arguments aren't a JSON object.

## why

terminus review 'a18385fbd647' raised this as blocking ('chat-completions-unchecked-portable-fallback'), under `reasoning-replay-boundaries`: fallback is allowed "only when valid portable history can be constructed; otherwise fail before provider activity." michael parked it for the upcoming full-pane review pass. it is latent: the codex stream parser already rejects non-object arguments at capture, so only a hand-edited or foreign session file reaches it. plain chat-completions history is never validated this way either, so decide during the fix whether the check covers only continuation-bearing messages or all re-sent tool calls. the quality doesn't define "valid portable history"; if this keeps producing new readings, define it in the canon.
