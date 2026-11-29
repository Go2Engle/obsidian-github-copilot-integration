# Architecture

How the plugin is built today. Where it is going is in `product-spec.md`; why it is built this way is in `adr/`. Update this file in the same change that alters the structure.

## Runtime model

The plugin runs inside Obsidian's renderer process. It does not call Copilot directly: `@microsoft/copilot-sdk` spawns the locally installed Copilot CLI as a separate process and talks to it over JSON-RPC (stdio on macOS/Linux, TCP on Windows). The CLI runs the agent loop, model calls and tools. See ADR 0002.

Copilot CLI discovery:

- **Windows:** npm global (`%APPDATA%\npm`), winget links (`%LOCALAPPDATA%\Microsoft\WinGet\Links`), scoop shims (`%USERPROFILE%\scoop\shims`), then the user and machine `PATH` from the registry via PowerShell (Obsidian's own `PATH` is often restricted), then `where copilot`
- **macOS/Linux:** `/opt/homebrew/bin/copilot`, `/usr/local/bin/copilot`, then `which copilot`
- A path set in the settings (CLI path override) takes precedence over discovery

Session policy (ADR 0009, interim until `tool-permissions`):

- **Tools are denied:** every session (chat and editor actions) uses `denyAllTools`, which rejects each tool permission request with feedback that tools are not available. Nothing calls `approveAll`.
- **Working directory:** the CLI process and every session run in an empty, plugin-owned directory outside the vault, created before the CLI starts (macOS `~/Library/Application Support/copilot-agents/workspace`, Windows `%LOCALAPPDATA%\copilot-agents\workspace`, Linux `$XDG_STATE_HOME/copilot-agents/workspace`). If it cannot be created, the CLI is not started.

## Source files

- **`src/main.ts`** — Plugin entry point. `CopilotPlugin` (extends Obsidian `Plugin`), settings tab (including the model catalog), action modal and the core `executeAction()` streaming logic. Manages CLI detection, SDK client lifecycle, session creation and text insertion. Registers the inline edit command and the "Send to Copilot Chat" context menu.
- **`src/chatView.ts`** — Sidebar chat panel (`ItemView`). Chat threads, message rendering via `MarkdownRenderer`, streaming responses, selection context chips. `setContextAndFocus()` takes text from the context menu and shows a dismissible chip above the input.
- **`src/chatSession.ts`** — Manages `CopilotSession` instances per chat thread and runs each message as a turn through `runTurn()`; drops a session whose cancel the CLI did not confirm.
- **`src/turnRunner.ts`** — `runTurn()`: sends one prompt and waits for the turn to end (completed, cancelled, failed or inactive), with a per-turn event subscription. Takes a narrow session interface and injectable timers, so it runs in unit tests without the SDK.
- **`src/sessionPolicy.ts`** — Interim session policy from [ADR 0009](adr/0009-deny-tools-and-own-working-directory.md): `denyAllTools` permission handler and `getWorkspaceDirectory()` for the per-OS working directory. Pure functions, no Obsidian or SDK runtime dependency.
- **`src/chatTypes.ts`** — Types and constants for chat (`ChatMessage`, `ChatThread`, `CopilotChatSettings`).
- **`src/inlineEditPopup.ts`** — Floating inline edit popup above the selection (`EditorView.coordsAtPos()`): input, submit, append/replace toggle. Enter submits, Escape dismisses.
- **`src/inlineDiffView.ts`** — CM6 state field and widgets that show a proposed edit as an inline diff with keep/undo before it is committed (`showInlineDiff()`).
- **`src/spinnerPlugin.ts`** — CM6 ViewPlugin rendering the braille spinner (`LoaderWidget`) and streamed text preview (`ContentWidget`) as decorations.
- **`src/requestPositionTracker.ts`** — CM6 StateField that maps tracked selection ranges through document changes, so insertions land correctly while the document changes during streaming.

## Data flow (editor actions)

1. User triggers an action (command palette or direct command) → `executeAction()`
2. A Copilot session is created with system prompt plus selection/context
3. `runTurn()` sends the prompt and forwards `assistant.message_delta` chunks while the turn runs
4. `spinnerPlugin.processText()` updates CM6 decorations for the live preview
5. When the turn completes (`session.idle`), the text is inserted as one undo step, or reviewed via the inline diff. A failed, inactive or cancelled turn inserts nothing
6. Decorations are cleared and the session is disconnected in the background

## Key patterns

- **Streaming preview:** text is shown through CM6 decorations (non-destructive) while streaming, then committed as one editor transaction.
- **Position tracking:** `requestPositionTracker` keeps the insertion target correct while the document changes.
- **Turns:** `src/turnRunner.ts` runs every turn (chat and editor actions). A turn has no total time limit; it ends on `session.idle` (completed), `session.error` (failed), cancel, or 5 minutes without any event from the CLI (inactive).
- **Abort handling:** an AbortController per turn (in chat the Stop button or Escape in the chat input; a global Escape listener for editor actions, tracked for cleanup on unload). Aborting calls `session.abort()` and waits up to 10 s for `session.idle`; if the CLI does not confirm, the chat drops that thread's session and the next message creates a new one. In chat, the Send button reads Stop while a turn runs; after a cancel it is disabled until the turn has ended, then reads Send again. Enter does nothing while a turn runs, and the model select is disabled for the whole turn. Sessions are disconnected in the background, so a CLI that does not answer cannot block the end of a turn.
- **Action system:** actions are `{name, icon, system, prompt, replaceSelection}`. Eight defaults; users add custom actions in settings. Each action is both a palette item and a standalone command.
- **Chat context injection:** "Send to Copilot Chat" stores the selection as `pendingSelectionContext`, shown as a chip and injected by `buildPromptWithContext()` on send.
- **Per-turn subscriptions:** each turn subscribes to its session's events for exactly as long as it runs, so output of one turn never reaches another.
- **Plugin data file:** plugin options sit at the top level of `data.json` and chat history under `chatSettings`. Every write goes through `CopilotPlugin.updateData()`, which runs writes one after another and applies each on top of the current file, so saving one part never drops the other (`saveSettings()`, `saveChatSettings()`).

## Build

esbuild (`build.js`): entry `src/main.ts` → `dist/main.js` (CommonJS, ES2018). `build.js` also patches the bundled SDK; see AGENTS.md for the patch list and externals.

## Tests

`node --test tests/`. Tests transpile `src/*.ts` with TypeScript and stub `obsidian`, the SDK and local modules. Shared helpers live in `tests/helpers/`: `loadSource(file, mocks)` transpiles a module and resolves its imports from `mocks` first, and `fakeTimers()` is a manual clock for `runTurn`'s injectable timers.

CI (`.github/workflows/ci.yml`) runs on every push and pull request, on Node 20: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:release`. The release workflow (`main.yml`) runs `npm ci`, `npm test` and the build again before it publishes.

`npm run test:integration` (`node --test tests-integration/`) runs opt-in tests against the installed Copilot CLI with the real SDK: `tool-permissions.test.cjs` creates sessions with the plugin's session policy and checks that shell, write, read and URL tool requests are rejected and have no effect, and reports tools that ran without a permission request; `turn-lifecycle.test.cjs` runs `runTurn()` against the CLI and checks that a turn ends with `session.idle` and that `session.abort()` is confirmed by `session.idle` within 10 s, with the session usable afterwards. They need `copilot login` and network access, use premium requests, take a few minutes, and skip when the CLI is missing or signed out. They are not part of `npm test` or CI.

## Target architecture

Where the code is going (ADR 0011). Sections above describe today's code; new modules go straight into this structure, and existing code moves when a change touches it.

```mermaid
flowchart LR
  UI["ui/<br/>views, modals, settings tab, CM6"] --> CORE
  MAIN["main.ts<br/>composition root"] --> UI
  MAIN --> ADP
  ADP["adapters/<br/>sdk · obsidian · smart-connections · node"] -- implement --> PORTS
  subgraph CORE["core/ (no outside imports)"]
    SVC["services and domain logic"] --> PORTS["ports/<br/>interfaces"]
  end
  ADP --> EXT["Copilot SDK/CLI · Obsidian API · Smart Connections · file system"]
```

### Dependency rules

| Folder | May import | Must not import |
|---|---|---|
| `src/core/` (incl. `ports/`) | other `core/` modules | `obsidian`, `@microsoft/copilot-sdk`, `@codemirror/*`, `node:*` (also no type-only imports) |
| `src/adapters/<system>/` | `core/`, its own outside system | `ui/`, other adapters |
| `src/ui/` | `core/`, `obsidian`, `@codemirror/*` | `@microsoft/copilot-sdk`, `adapters/` |
| `src/main.ts` | everything | — |

Enforced by `npm run lint` (`eslint.config.mjs`, also in CI), one block per folder. Package bans use `@typescript-eslint/no-restricted-imports`, which also catches `import type` and `import x = require()`. Bare Node built-in names come from `node:module`'s `builtinModules`. Relative imports between folders are checked by the local rule `architecture/folder-boundaries` (`eslint-rules/folder-boundaries.mjs`). It maps both ends of an import to `core`, `adapters/<system>` or `ui` relative to ESLint's working directory, so it covers any adapter folder without listing them. In `src/core/`, `no-restricted-syntax` also forbids `import('…')` types, dynamic `import()` and `require()`. Files directly in `src/` (today's modules and `main.ts`) are unrestricted. `tests/architecture-rules.test.cjs` lints fixtures under `tests/fixtures/architecture/` and checks that each forbidden import is reported and the allowed ones are not.

### Ports

| Port | Purpose | Adapter |
|---|---|---|
| `CopilotRuntime` | start/stop the CLI, state (`starting`, `ready`, `missing`, `incompatible`, `signed-out`, `crashed`), create and resume sessions, list models | `adapters/sdk` |
| `CopilotSession` | send a prompt, receive core `TurnEvent`s, abort, close | `adapters/sdk` (maps SDK `SessionEvent` to `TurnEvent`) |
| `PermissionPrompt` | ask the user to approve a tool call | `ui/` (approval dialog, M2); interim deny-all policy in `core/` |
| `SettingsStorage` | read and write the plugin data file | `adapters/obsidian` (`loadData`/`saveData`) |
| `LogSink` | write log lines | `adapters/node` (rotating file, ADR 0008) |
| `VaultAccess` | read, search and write notes in scoped folders | `adapters/obsidian` |
| `SemanticIndex` | semantic search, related notes, blocks | `adapters/smart-connections` (ADR 0005) |
| `Clock` / timers | time and timeouts, faked in tests | `adapters/node` |

### Modules per capability

| Capability | `core/` | Adapters | `ui/` |
|---|---|---|---|
| `plugin-settings` | settings model, defaults, validation, migration, `SettingsStore` with change events | `SettingsStorage` (obsidian) | settings tab shell, one section per capability |
| `diagnostics-logging` | `Logger` (levels, redaction) | `LogSink` (node), CLI log level via `CopilotRuntime` | logging section |
| `runtime-connection` | runtime state machine, version and sign-in rules | `CopilotRuntime` (sdk: discovery, env, start/stop, `getAuthStatus`) | runtime status display |
| `chat-session` | `runTurn`, turn and conversation-session lifecycle | `CopilotSession` (sdk) | chat view |
| `chat-controls` | edit/resend and regenerate rules | — | message actions |
| `conversation-history` | conversation model, store | `SettingsStorage` or a dedicated storage port | conversation list |
| `vault-context` | context building, size limits | `VaultAccess` (obsidian) | context chips |
| `custom-agents` | agent definition parsing and validation | vault file loading (obsidian) | agent picker |
| `mcp-servers` | MCP config parsing, server status and failure model (ADR 0010) | status from `CopilotRuntime` (sdk) | MCP status, failure notices |
| `tool-permissions` | permission policy | `PermissionPrompt` (ui) | approval dialog |
| `semantic-context` | ranking and context assembly | `SemanticIndex` (smart-connections) | related-notes chips |
| `vault-tools` | tool definitions, scoping, undo journal | `VaultAccess` (obsidian), SDK tool registration (sdk) | diff preview |
| `editor-actions` | action model, prompt building | — | action palette, inline edit, CM6 helpers |

### Events and errors

- Core services expose typed events (for example `RuntimeStateChanged`, `SettingsChanged`, `TurnEvent`, `McpServerFailed`) through a small subscribe/unsubscribe emitter in `core/`; the UI subscribes, core never calls the UI.
- Failures cross the boundary as core error types with a user-facing reason (`CliMissing`, `CliIncompatible`, `SignedOut`, `McpServerFailed`, `TurnInactive`, …). Adapters translate SDK and OS errors into these; the UI decides how to show them (notice, inline message, status). Logging happens where the error is translated.

### Migration of existing code

- `src/turnRunner.ts` → `core/turn/`. Its `TurnSession` becomes the `CopilotSession` port, and the type-only import of the SDK's `SessionEvent` is replaced by a core `TurnEvent` mapped in `adapters/sdk`.
- `src/sessionPolicy.ts` → the deny-all policy to `core/permissions/`, `getWorkspaceDirectory` to `adapters/node/` (it reads platform paths).
- `src/chatSession.ts`, CLI discovery and client lifecycle from `src/main.ts` → `adapters/sdk/` and `core/` in the `chat-session` and `runtime-connection` changes.
- `src/spinnerPlugin.ts`, `src/requestPositionTracker.ts`, `src/inlineDiffView.ts`, `src/inlineEditPopup.ts` → `ui/editor/` when `editor-actions` is touched.
- `src/chatView.ts` → `ui/chat/`, shrinking as its logic moves to core.
