# Tasks

## 1. Turn runner

- [ ] 1.1 Add `src/turnRunner.ts` with `runTurn(session, prompt, options)` and the narrow session interface, as described in design.md; verify `npx tsc --noEmit` passes
- [ ] 1.2 Add `tests/turn-runner.test.cjs` with a fake session and fake timers covering: completion on `session.idle` after deltas; a turn longer than 60 s (simulated) completes; inactivity after 5 min calls `abort` and returns `inactive`; events reset the inactivity timer; cancel calls `abort`, ignores later deltas and returns `cancelled` with `cancelConfirmed: true` on idle; cancel without idle returns `cancelConfirmed: false` after 10 s; `session.error` returns `failed` with the message and ignores later deltas; a rejected `send` returns `failed`; the subscription is removed in every case; verify `npm test` passes
- [ ] 1.3 Run `npm test` and `npm run build:release`; both pass

## 2. Chat uses the turn runner

- [ ] 2.1 Change `ChatSessionManager.sendMessage` (`src/chatSession.ts`) to call `runTurn` and return its result, remove `handlerRegistered`, `_currentDeltaHandler` and `activeMessageId`, and drop the session when `cancelConfirmed` is false; verify with a test that loads `src/chatSession.ts` with a fake client that an unconfirmed cancel disconnects the session and the next send creates a new one
- [ ] 2.2 Change `CopilotChatView.handleSendMessage` and `handleAbort` (`src/chatView.ts`): Send and model select disabled until the turn returns; `handleAbort` only aborts; `finally` clears only its own controller; final text per status with `_Cancelled_` / `_Error: …_` lines and `streaming: false`; verify with a test using a stub session manager that Send stays disabled after Escape until the turn returns, and that a second turn's output is not added to the first message
- [ ] 2.3 Run `npm test` and `npm run build:release`; both pass

## 3. Editor actions use the turn runner

- [ ] 3.1 Change `executeAction` (`src/main.ts`) to call `runTurn` with the action's abort signal and insert or diff only on `completed`; show a notice for `failed` and `inactive`; add a `./turnRunner` stub entry to `tests/model-catalog.test.cjs`; verify with a test that a `failed` and a `cancelled` result leave the editor stub untouched and a `completed` result calls `replaceRange`
- [ ] 3.2 Run `npm test` and `npm run build:release`; both pass

## 4. Docs and manual check

- [ ] 4.1 Update `docs/architecture.md`: data flow step 3-6 (send, idle, insert only on completion), Abort handling (calls `session.abort()`, waits for idle up to 10 s), Session event pattern (per-turn subscription in `src/turnRunner.ts` replaces the shared delta handler), and add `src/turnRunner.ts` to the source files; verify the old `_currentDeltaHandler` description is gone
- [ ] 4.2 Manual check in the dev vault with CLI 1.0.117: a chat prompt that produces a reply longer than 60 s completes; Escape mid-reply marks the message cancelled and Send comes back only after the CLI is idle; an immediate follow-up message shows no text from the cancelled reply; a "Plan" action longer than 60 s inserts the full text; Escape during an action inserts nothing. Note whether `session.idle` follows `abort()` and whether any `session.error` was not final
- [ ] 4.3 Run `npm test` and `npm run build:release`; both pass
