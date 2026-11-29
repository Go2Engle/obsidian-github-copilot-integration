# Proposal

## Why

The M0 refactors (`plugin-settings` store, `runtime-connection` manager, `chat-session` ownership of turns) will move most of `src/main.ts` and `src/chatView.ts`. Before they start, the behaviour these three inherited capabilities have today needs to be written down as specs, so each refactor has a contract to preserve and a reviewer can tell an intended change from an accidental one. This is part 1 of 2 of the baseline from `docs/product-spec.md` (Capability breakdown, "How to apply this in OpenSpec").

## What Changes

- Adds baseline requirements that describe current, user-visible behaviour for `plugin-settings`, `runtime-connection` and `chat-session`.
- Requirements already in `openspec/specs/` (from the archived fix changes) are not repeated.
- Known bugs and gaps, and behaviour that contradicts an accepted ADR, are listed below and are **not** requirements.
- No code, test or build changes.

Out of scope:
- Part 2 capabilities: `conversation-history`, `vault-context`, `editor-actions`. Their behaviour (saving and creating conversations, note and selection context, actions, inline edit, the `defaultModel` and `actions` settings) stays out even where it shares code with this part.
- Any code change, including the fixes for the gaps below.
- Moving code into the ADR 0011 structure (`src/core`, `src/adapters`, `src/ui`).
- Capabilities that do not exist yet (`diagnostics-logging`, `chat-controls`, `tool-permissions` beyond what is specced, and the rest of M1–M3).

Settings and logging: no settings are added or changed, and no log output changes. The baseline records the existing settings `cliPathOverride` and `cliPath` (runtime-connection) and `defaultChatModel` (chat-session). `plugin-settings` owns no options of its own today.

## Capabilities

### New Capabilities
- `runtime-connection`: finding the Copilot CLI (per OS, or the path override), starting it as a separate process with the per-OS transport, the model catalog of the connection, reconnecting, stopping on unload, and using the CLI's own login and configuration.

### Modified Capabilities
- `plugin-settings`: adds the baseline for defaults, per-option validation with fallback, and saving on every change. The existing save-coordination requirements stay unchanged.
- `chat-session`: adds the baseline for opening the chat, sending and streaming, one session per conversation, the chat system message, model choice per conversation, and what happens without a connection, on a failed session start and when the chat view closes. The existing turn, cancel and working-directory requirements stay unchanged.

## Known gaps

Current behaviour that is a bug, a gap against the product spec, or contradicts an accepted ADR. None of it is a requirement. IDs refer to `docs/reviews/2026-11-28-codebase-review.md`; "—" means not in the review. Later changes follow the review's M0 order (section 5): `plugin-settings` (step 2), `diagnostics-logging` (step 3), `runtime-connection` 4a and 4b (step 4), then the first `chat-session` change.

| ID | Capability | Current behaviour | Fixed by |
| --- | --- | --- | --- |
| F6 | runtime-connection | Plugin load waits for CLI discovery (up to 8 s PowerShell lookup on Windows), CLI start and the model list before any command is registered. The chat view does not show a runtime state. | runtime-connection 4a |
| F7 | runtime-connection | No CLI version or protocol check (contradicts ADR 0006). "Not found" names no required version; an incompatible CLI or a wrong override path shows only the raw error as "Copilot failed to initialize: …". | runtime-connection 4b |
| F8 | runtime-connection, chat-session | No sign-in detection (contradicts ADR 0007). Signed out, the user sees "could not load models" or a generic "Failed to create session"; the real session error is only logged. | runtime-connection 4b; chat-session (pass errors through) |
| F9 | runtime-connection | A CLI that exits after start goes unnoticed; every later request fails and nothing restarts it. Reconnect is only shown while "Use custom CLI path" is on. | runtime-connection 4a (Reconnect always visible), 4b (crash detection, restart) |
| F10 | runtime-connection | The CLI gets a fixed, minimal environment: on macOS/Linux only a fixed `PATH`; on Windows a `Path` and a few variables. No `HOME`, proxy, CA, `TEMP` or `COPILOT_HOME`; npm-installed CLIs and user MCP servers that need Node or Python on `PATH` can fail. A user-set `COPILOT_HOME` is not passed on, so the CLI reads its default configuration location instead. | runtime-connection 4a (env policy ADR) |
| F11 | runtime-connection | macOS/Linux discovery checks only `/opt/homebrew/bin` and `/usr/local/bin`, then `which copilot` with Obsidian's `PATH`. `~/.local/bin`, Linuxbrew and the npm global prefix are missed. | runtime-connection 4a |
| F12 | runtime-connection | Windows `.cmd`/`.bat` shims run through `cmd.exe /c <path>`; paths with spaces and parentheses (the settings tab's own example) are not verified and may break. | runtime-connection 4a |
| — | runtime-connection, chat-session | After a failed CLI start the plugin keeps the client that failed to start. Chat and actions then do not say "not initialized"; they try to create a session and fail with a session error. | runtime-connection 4a |
| F13 | runtime-connection | No lock on start/stop: a double Reconnect, or Reconnect during startup, can start two CLI processes. Unload does not wait for `stop()` and does not close chat sessions first. | runtime-connection 4a |
| ADR 0008 | runtime-connection | The CLI's log level is not set from the plugin (`observability.logLevel` unused); no log file exists. | diagnostics-logging |
| F16 | plugin-settings, chat-session | Two default-model settings: the settings tab's "Default model" (`defaultModel`) does not apply to chat; chat uses `defaultChatModel` (default `auto`), which has no UI. The chat data section is merged into defaults without validation. No settings version or migration. | plugin-settings |
| F2 (rest) | plugin-settings | Each open chat view keeps its own copy of the chat data; with two chat views the last save wins. | plugin-settings |
| — | plugin-settings | No change events: options are read when next used; the CLI path applies only on Reconnect. The settings tab is not one section per capability (FR-15). | plugin-settings |
| — | chat-session | Sessions are not resumed: after a restart, a model change or a Reconnect, the next message starts a new session that does not know the conversation's earlier turns, although they are still shown. | chat-session |
| — | chat-session | No tool, MCP or sub-agent activity is shown in the chat (FR-4); sub-agent streaming is turned off. | chat-session |
| — | chat-session | When the conversation's model is not in the catalog, the picker switches to the first model and starts a new session without telling the user. The fallback itself is baseline; the missing notice is the gap. | chat-session (notify the user) |
| F18 | chat-session | Closing a session only detaches it: every chat thread stays in the CLI's session store with its prompt text, and is never deleted. | conversation-history (decides retention) |
| — | runtime-connection | Reconnect cancels running chat turns but not running editor actions or inline edits; those fail when the old CLI stops. | part 2, editor-actions |

Other part 2 gaps (F5, F14, F15, F17, F19, F20, F21) and notes without behaviour (F22 build patches, F24 CI, F25 dead code) are left to part 2 or to the change that touches the code.

## Review decisions

Answers from the review on 2026-11-29; the specs follow them.

- **Model catalog** stays in `runtime-connection`: it is loaded per connection, cleared on Reconnect and retried from the settings tab. `chat-session` owns the per-conversation model choice.
- **Opening the chat view** (ribbon icon, "Open chat", "Toggle chat") stays in `chat-session`.
- **`defaultModel` and `actions`** are specced with `editor-actions` in part 2.
- **Model picker fallback** to the first listed model is baseline behaviour; the missing notice is a gap (see Known gaps).
- **F18 session retention**, **`COPILOT_HOME`** (part of F10) and **Reconnect during an editor action** are known gaps (see the table).

## Questions for review

None open.

## Impact

- New: `openspec/specs/runtime-connection/spec.md` (on archive).
- Extended: `openspec/specs/plugin-settings/spec.md`, `openspec/specs/chat-session/spec.md` (on archive).
- No change to `src/`, `tests/`, `build.js`, `docs/architecture.md` or settings data.
