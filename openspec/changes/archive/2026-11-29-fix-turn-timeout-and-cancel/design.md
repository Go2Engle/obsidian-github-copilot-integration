# Design

## Context

See proposal.md (Why). Turns run in two places today:

- **Chat:** `CopilotChatView.handleSendMessage` → `ChatSessionManager.sendMessage` → `session.sendAndWait({ prompt })` (`src/chatView.ts:434-546`, `src/chatSession.ts:62-95`). Deltas reach the view through one `assistant.message_delta` listener per session that forwards to a single `_currentDeltaHandler` shared by all threads, filtered by a global `activeMessageId`. `handleAbort` aborts the view's `AbortController`, clears it and re-enables Send.
- **Editor actions:** `executeAction` creates a session, adds its own delta listener, awaits `sendAndWait`, and in `finally` inserts or diffs the text unless the controller was aborted (`src/main.ts:609-775`). The global Escape handler aborts all action controllers (`src/main.ts:297-303`).

SDK facts this design relies on (2.0.4): `session.send()` resolves with the message id once the prompt is queued; `session.on(handler)` returns an unsubscribe function; the runtime emits `session.idle` when the session has nothing in flight and `session.error` for failures; `session.abort()` asks the runtime to stop the current turn and keeps the session usable.

## Goals / Non-Goals

**Goals:**
- One turn runner used by chat and editor actions, testable with a fake session and fake timers, without Obsidian or the SDK.
- Event subscriptions that live exactly as long as one turn.

**Non-Goals:**
- A general session manager or runtime state (`runtime-connection`).
- Rendering tool or sub-agent events.

## Decisions

### A turn runner module `src/turnRunner.ts`

`runTurn(session, prompt, options)` where `session` only needs `send`, `on` and `abort` (a narrow interface, so tests pass a fake). Options: `onDelta(text)`, `signal` (cancel), and for tests `inactivityMs` (default 300 000), `abortConfirmMs` (default 10 000) and `timers` (`setTimeout`/`clearTimeout`). It returns `{ status, text, error?, cancelConfirmed? }` with status `completed | cancelled | failed | inactive`. It never throws for turn outcomes.

States and transitions:

1. **Running.** Subscribe with `session.on(handler)` **before** `send`, so no early event is lost. Every event restarts the inactivity timer. `assistant.message_delta` appends to the text and calls `onDelta`. `session.idle` ends the turn as `completed`. A rejected `send` ends it as `failed`.
2. **Ending.** Entered on cancel (`signal` aborted), on inactivity, or on `session.error`. From here on, deltas are ignored. On cancel and inactivity, call `session.abort()` (errors are caught; the confirm timer still runs). In every case, wait for `session.idle` or the confirm timer, whichever comes first. The outcome is `cancelled`, `inactive` or `failed`, and `cancelConfirmed` says whether `session.idle` arrived.
3. **Done.** Unsubscribe and clear both timers in `finally`.

A completed turn returns the streamed text; if no deltas arrived (a session without streaming), it falls back to the content of the last `assistant.message`.

Why not `sendAndWait` with a large timeout: it cannot be cancelled, keeps its own subscription, and would still need a separate inactivity check. `send` plus our own wait gives one place for all four endings.

Why a 5-minute inactivity limit rather than a total limit: long replies keep sending events, so they are never cut off, while a hung CLI still ends. 5 minutes covers slow models that think silently before answering. Not a setting (proposal, out of scope).

Why wait for `session.idle` after an error: a turn is only over for the CLI when the session is idle, and the next message must not overlap (spec: turns do not overlap).

### Chat changes

- `ChatSessionManager.sendMessage(thread, prompt, onDelta, signal)` calls `runTurn` and returns its result. Remove `handlerRegistered`, `_currentDeltaHandler` and `activeMessageId`. If `cancelConfirmed` is false, remove the thread's session from the map at once and disconnect it in the background, so the next message creates a new session (spec: a cancel the CLI does not confirm drops the session). The disconnect is not awaited because a CLI that did not confirm the cancel may not answer it either; `executeAction` disconnects its session in the background for the same reason.
- `CopilotChatView`: keep the controller in a local for the turn. While the turn runs, the Send button becomes a Stop button (label "Stop", the `mod-cta` accent removed, enabled) and its click handler calls `handleAbort` instead of `handleSendMessage`; the click handler decides by whether a turn is running, so there is still one button and one listener. After an abort the button is disabled until `sendMessage` returns, then it reads Send again. Enter does nothing while a turn runs. The model select stays disabled for the whole turn. `handleAbort` only aborts; it no longer clears the controller or re-enables Send. The `finally` block clears `this.abortController` only if it is still this turn's controller.
- Final message text per status: `completed` → the reply; `cancelled` → received text plus a `_Cancelled_` line; `failed` / `inactive` → received text plus `_Error: …_`. In every case `streaming` is set to false before saving, so a reload shows a normal message.
- Disabling the model select during a turn avoids destroying a session in the middle of a turn (`src/chatView.ts:160-166`).

### Editor action changes

- `executeAction` calls `runTurn(session, prompt, { onDelta, signal: abortController.signal })` instead of its own listener and `sendAndWait`.
- Insert or diff only when `status === 'completed'` and the text is not empty. `failed` and `inactive` show a notice with the reason; `cancelled` shows none (as today). Spinner, tracker and session cleanup stay in `finally`.
- The global Escape handler is unchanged (review F19 is out of scope); it now really stops the turn because `runTurn` reacts to the aborted signal.

### Tests

- `tests/turn-runner.test.cjs` loads `src/turnRunner.ts` through the existing transpile-and-stub loader, with a fake session (emit events on demand, record `abort` calls) and fake timers.
- `ChatSessionManager` is loaded the same way with a fake client to test session dropping.
- `tests/model-catalog.test.cjs` gets a `./turnRunner` stub entry, since `main.ts` imports it.

## Risks / Trade-offs

- [A `session.error` that is not final (e.g. a retried request)] → the turn ends as failed, which is safe but may cut off a reply that would have recovered. Task 4.2 checks errors manually; adjust if the runtime marks recoverable errors.
- [`session.idle` might not follow `abort()` on CLI 1.0.117] → the 10-second confirm timer ends the turn anyway and the session is dropped; conversation context on the CLI is lost for that thread, as after a restart today.
- [A stale `session.idle` from an earlier turn arriving after subscribe] → turns don't overlap, so the previous turn already consumed its idle before this turn starts.
- [Overlap with `restrict-agent-tools`, which edits the same `createSession` calls] → small, mechanical rebase.

## Migration Plan

No data migration. Messages saved with `streaming: true` by older versions are not fixed by this change (review F14). Rollback is reverting the change.
