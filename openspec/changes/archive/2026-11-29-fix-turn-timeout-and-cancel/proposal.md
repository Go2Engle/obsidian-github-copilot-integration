# Proposal

## Why

Two linked bugs in how a turn (one prompt and its reply) runs (review findings F3 and F4, `docs/reviews/2026-11-28-codebase-review.md`):

- **F3, fixed 60-second limit.** Chat and editor actions wait with `sendAndWait` and no timeout argument (`src/chatSession.ts:94`, `src/main.ts:701`), so the SDK's 60-second default applies. Longer replies fail while the CLI keeps working. After the failure, editor actions insert or offer the partial text (`src/main.ts:709-771`), and in chat later output overwrites the error (`src/chatView.ts:528-538`).
- **F4, Cancel doesn't cancel.** Escape only flags an `AbortController`; `session.abort()` is never called (`src/chatView.ts:548-559`, `src/main.ts:297-303`). The turn keeps running on the CLI. In chat, Send is enabled again at once. The old turn's remaining output then shows up in the next message (`src/chatSession.ts:73-92`), and its cleanup clears the new turn's cancel state (`src/chatView.ts:544`).

They have to be fixed together: today the 60-second limit is the only thing that ends a cancelled turn. Raising the limit without a real cancel would make the leak last longer.

## What Changes

- A turn has no fixed total time limit. It ends when the reply completes, when the user cancels, when the CLI reports an error, or when the CLI has sent nothing for 5 minutes (inactivity limit).
- Cancel (the Stop button or Escape in the chat input, Escape during an editor action) stops the turn on the CLI and waits for the CLI to confirm. If the CLI does not confirm within 10 seconds, the plugin drops that session, and the next chat message starts a new one.
- In chat, the Send button turns into a Stop button while a turn runs, so cancelling is visible; after a cancel it stays disabled until the turn has fully ended, then reads Send again. A new message cannot be sent before that. Output from an earlier turn never appears in a later message. A cancelled or failed message keeps the text received so far and shows that it was cancelled or what went wrong.
- An editor action or inline edit that fails, times out or is cancelled inserts nothing and offers no diff.
- Both chat and editor actions run turns the same way, through one shared piece of code.

Out of scope:
- Showing tool, MCP and sub-agent events (`chat-session`, later change).
- Edit and resend, regenerate (`chat-controls`).
- Which key presses count as cancel, and where (review F19, the global Escape handler); this change keeps today's keys.
- Detecting a crashed CLI or restarting it (`runtime-connection`, review F9).
- A setting for the inactivity limit.

Settings and logging: no settings are added or changed. No new log output; `diagnostics-logging` does not exist yet.

## Capabilities

### New Capabilities
- `chat-session`: ADDED requirements for when a chat turn ends, what cancel does, that turns do not overlap, and what a failed or cancelled message shows. The baseline change adds the existing session behaviour separately.
- `editor-actions`: ADDED requirements that an action has no fixed time limit, that cancel stops it on the CLI, and that a failed or cancelled action changes nothing in the note. The baseline change adds the existing behaviour separately.

### Modified Capabilities
- None. No main specs exist yet.

## Impact

- Code: `src/chatSession.ts` (send, abort, per-turn event handling), `src/chatView.ts` (send and cancel state, message rendering after cancel or error), `src/main.ts` (`executeAction`), and one new module for running a turn.
- SDK: `session.send`, `session.on` (returns an unsubscribe function), the `session.idle` and `session.error` events, and `session.abort()`, all in 2.0.4. No SDK version or `build.js` patch change.
- Tests: first tests of the send path, with a fake session that emits deltas, idle and errors on demand.
- Docs: `docs/architecture.md` (data flow, abort handling, session event pattern).
- Overlap: `restrict-agent-tools` touches the same `createSession` calls; whichever change lands second rebases on the other.
