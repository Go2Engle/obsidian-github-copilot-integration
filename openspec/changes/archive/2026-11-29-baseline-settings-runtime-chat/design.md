# Design

## Context

See proposal.md (Why). This is a spec-only baseline: the requirements describe code that already exists on `release/1.5` (d20988c). There is nothing to build.

## Goals / Non-Goals

**Goals:**
- Tie every added requirement to the code that implements it and to a test, where one exists, so a reviewer can check the baseline against the code.

**Non-Goals:**
- Design decisions. A spec-only change makes none: no code moves, no ports or folders are added, and no ADR is needed. Where the code and an accepted ADR disagree, the proposal lists it as a known gap instead of deciding anything here.
- New tests. Requirements without a test are marked "none"; the refactor changes that touch the code add them.

## Decisions

None (spec-only change).

## Evidence

Line numbers refer to d20988c. "none" means no automated test covers the requirement today. Tests are under `tests/` unless noted.

### runtime-connection

| Requirement | Code location | Existing test |
| --- | --- | --- |
| The plugin finds the Copilot CLI | `src/main.ts:41-60` (well-known locations per OS), `src/main.ts:63-68` (first existing file wins), `src/main.ts:72-92` (Windows registry `PATH` via PowerShell), `src/main.ts:95-105` (`where`/`which copilot` with the inherited env at `:97`). Current lists: see "CLI search order today" below | none |
| The CLI path override replaces discovery | `src/main.ts:141-146`, `src/main.ts:255-260` (defaults), `src/main.ts:413-415` (trimmed path used when on), `src/main.ts:915-929` (toggle, path field hidden at `:926`), `src/main.ts:932-976` (path field, Browse at `:951-975`, hidden at `:976`) | none |
| A missing CLI is reported and nothing starts | `src/main.ts:417-422` (notice text at `:418`); plugin load continues after `src/main.ts:338` | none |
| A failed CLI start is reported and the plugin still loads | `src/main.ts:472-477` (notice text at `:475`; returns before the catalog load at `:479-486`); `src/main.ts:338-395` (commands still registered). The client set at `:466` is kept after a failed `start()` (known gap) | none |
| The CLI runs as a separate process with the per-OS transport | `src/main.ts:443-466` (explicit `path`, `forSpawnedTcp` on Windows, `forSpawnedStdio` otherwise) | `model-catalog.test.cjs:166` (spawned runtime options; transport not asserted) |
| Windows command shims can be used as the CLI | `build.js:24-35` (patch), `build.js:55-57` (build fails when the patch does not match) | none (build check only; not run on Windows, see F12) |
| The plugin uses the Copilot CLI's own login and configuration | `src/main.ts:459-464` (no `github` options, so the SDK uses the logged-in user: `node_modules/@microsoft/copilot-sdk/dist/client.js:869`); `src/main.ts:141-146` (no credential setting); `src/main.ts:110-128` (the CLI's own configuration is not redirected; a user-set `COPILOT_HOME` is not passed on either, F10) | none in `tests/`; `tests-integration/*.test.cjs` run against the logged-in CLI. MCP scenario: observed test run recorded in ADR 0010 (Context) |
| The connection loads a model catalog | `src/main.ts:479-486` (load after start, failure notice at `:485`; the success notice at `:481` is not a requirement), `src/main.ts:489-507` (policy filter `:498-500`, empty list `:501-503`) | `model-catalog.test.cjs:87`, `:126` |
| The model catalog can be retried from the settings tab | `src/main.ts:864-874`, `src/main.ts:902-907` (background load on open), `src/main.ts:994-1001` (Retry), `src/main.ts:516-520` (chat pickers updated) | `model-catalog.test.cjs:87` |
| A catalog only applies to the connection it came from | `src/main.ts:494-497` | `model-catalog.test.cjs:111` |
| Reconnect restarts the connection with the current settings | `src/main.ts:978-989` (the Reconnect action; when it is shown is not part of the requirement, see gap F9), `src/main.ts:398-408` (close chat sessions, stop, clear catalog), `src/chatView.ts:220-223` (cancel turn, close sessions) | `model-catalog.test.cjs:155` |
| The CLI is stopped when the plugin unloads | `src/main.ts:522-533` | none |

### plugin-settings

| Requirement | Code location | Existing test |
| --- | --- | --- |
| Plugin options start from their defaults | `src/main.ts:165-173` (defaults, non-object data), `src/main.ts:255-260`, `src/main.ts:817-818` | none |
| An invalid saved option falls back on its own | `src/main.ts:148-163` (entry check), `src/main.ts:175-189` (per-option type checks, list filter at `:176`); missing built-in actions are added back afterwards at `src/main.ts:820-826` (editor-actions, part 2) | none |
| Option changes are saved as they are made | `src/main.ts:922-1118` (every `onChange` calls `saveSettings`), `src/main.ts:830-832` | `plugin-data.test.cjs:53`, `:61` (save path only, not the settings tab) |

### chat-session

| Requirement | Code location | Existing test |
| --- | --- | --- |
| The chat opens from the ribbon and commands | `src/main.ts:330-332` (ribbon), `src/main.ts:341-355` (commands), `src/main.ts:535-567` | none |
| The user sends a message from the chat input | `src/chatView.ts:152-160` (Enter, Shift+Enter), `src/chatView.ts:162-167`, `src/chatView.ts:554-560`, `src/chatView.ts:447-504` (trim, empty check `:453-454`, clear `:472`, messages `:477-502`) | `chat-turns.test.cjs:194`, `:220` (via the view, without DOM keys) |
| The reply streams into the chat | `src/chatView.ts:517-527`, `src/chatView.ts:410-445` (plain text while streaming, Markdown when final), `src/chatView.ts:544-548`; `src/turnRunner.ts:126-141` (final message without deltas) | `turn-runner.test.cjs:37`, `:67`; `chat-turns.test.cjs:233` |
| Each conversation has its own session | `src/chatSession.ts:14`, `src/chatSession.ts:26-61` (created with `thread.model`, reused at `:33-35`) | `chat-turns.test.cjs:97` (same session for the next message); `model-catalog.test.cjs:198` |
| Chat sessions are told to suggest content, not change files | `src/chatSession.ts:50-52` | none |
| The user picks the model per conversation | `src/chatView.ts:169-180` (picker, change closes session and saves), `src/chatView.ts:183-194`, `src/chatView.ts:574` (disabled during a turn); `src/main.ts:516-520` (catalog updates) | `model-catalog.test.cjs:87` (picker filled after retry) |
| A conversation whose model is not offered falls back to the first model | `src/chatView.ts:196-214` | `model-catalog.test.cjs:134`, `:145` |
| A new conversation starts with the chat default model | `src/chatView.ts:282-289`, `src/chatView.ts:70-71`, `src/chatTypes.ts:24-36`, `src/chatView.ts:673-678` | none |
| Without a connection the chat sends nothing | `src/chatView.ts:462-465` (notice text at `:463`; returns before the input is cleared at `:472`) | none |
| A session that cannot be created fails the turn and is retried | `src/chatSession.ts:57-60`, `src/chatSession.ts:73-76` (not cached, so retried); `src/chatView.ts:528-531`, `src/chatView.ts:539-548` | none |
| Closing the chat view ends its sessions | `src/chatView.ts:92-103` | none |

### CLI search order today

The spec states only the rule (well-known locations, then `PATH`, first existing file wins). These are the exact lists at d20988c, for review and for the `runtime-connection` 4a change that extends them (F11). The first file that exists is used.

**Windows** (`src/main.ts:45-56`, `:72-92`, `:95-105`):
1. `%APPDATA%\npm\copilot.cmd`
2. `%APPDATA%\npm\copilot`
3. `%LOCALAPPDATA%\Microsoft\WinGet\Links\copilot.cmd`
4. `%LOCALAPPDATA%\Microsoft\WinGet\Links\copilot`
5. `%USERPROFILE%\scoop\shims\copilot.cmd`
6. `%USERPROFILE%\scoop\shims\copilot.exe`
7. PowerShell `Get-Command copilot` with the user and machine `PATH` read from the registry (gives up after 8 s, `:82`; part of the startup delay in F6)
8. `where copilot` with Obsidian's environment

Entries 1–6 are skipped when the variable they use is not set.

**macOS and Linux** (same list on both, `src/main.ts:57-60`, `:95-105`):
1. `/opt/homebrew/bin/copilot`
2. `/usr/local/bin/copilot`
3. `which copilot` with Obsidian's environment

## Risks / Trade-offs

- [A requirement describes a gap as intended behaviour] → every requirement was checked against the review's findings; unclear cases were settled in review and are recorded in the proposal's "Review decisions".
- [Requirements without tests can drift silently during the refactors] → the evidence table marks them "none"; each M0 refactor change adds tests for the requirements it touches (`openspec/config.yaml`, tasks rule).
- [Line numbers go stale after the next commit] → they are pinned to d20988c and only serve this review.
