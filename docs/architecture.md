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
- **`src/chatSession.ts`** — Manages `CopilotSession` instances per chat thread. Delegates `assistant.message_delta` to a replaceable handler so handlers don't stack on reused sessions.
- **`src/sessionPolicy.ts`** — Interim session policy from [ADR 0009](adr/0009-deny-tools-and-own-working-directory.md): `denyAllTools` permission handler and `getWorkspaceDirectory()` for the per-OS working directory. Pure functions, no Obsidian or SDK runtime dependency.
- **`src/chatTypes.ts`** — Types and constants for chat (`ChatMessage`, `ChatThread`, `CopilotChatSettings`).
- **`src/inlineEditPopup.ts`** — Floating inline edit popup above the selection (`EditorView.coordsAtPos()`): input, submit, append/replace toggle. Enter submits, Escape dismisses.
- **`src/inlineDiffView.ts`** — CM6 state field and widgets that show a proposed edit as an inline diff with keep/undo before it is committed (`showInlineDiff()`).
- **`src/spinnerPlugin.ts`** — CM6 ViewPlugin rendering the braille spinner (`LoaderWidget`) and streamed text preview (`ContentWidget`) as decorations.
- **`src/requestPositionTracker.ts`** — CM6 StateField that maps tracked selection ranges through document changes, so insertions land correctly while the document changes during streaming.

## Data flow (editor actions)

1. User triggers an action (command palette or direct command) → `executeAction()`
2. A Copilot session is created with system prompt plus selection/context
3. The SDK streams `assistant.message_delta` events; chunks are accumulated
4. `spinnerPlugin.processText()` updates CM6 decorations for the live preview
5. On completion (or Escape abort) the final text is inserted as one undo step, or reviewed via the inline diff
6. The session is destroyed and decorations cleared

## Key patterns

- **Streaming preview:** text is shown through CM6 decorations (non-destructive) while streaming, then committed as one editor transaction.
- **Position tracking:** `requestPositionTracker` keeps the insertion target correct while the document changes.
- **Abort handling:** AbortController plus an Escape keydown listener; all in-flight requests are tracked for cleanup on unload.
- **Action system:** actions are `{name, icon, system, prompt, replaceSelection}`. Eight defaults; users add custom actions in settings. Each action is both a palette item and a standalone command.
- **Chat context injection:** "Send to Copilot Chat" stores the selection as `pendingSelectionContext`, shown as a chip and injected by `buildPromptWithContext()` on send.
- **Session event delegation:** one `assistant.message_delta` handler per chat session delegates to a replaceable `_currentDeltaHandler`.

## Build

esbuild (`build.js`): entry `src/main.ts` → `dist/main.js` (CommonJS, ES2018). `build.js` also patches the bundled SDK; see AGENTS.md for the patch list and externals.

## Tests

`node --test tests/`. Tests transpile `src/*.ts` with TypeScript and stub `obsidian`, the SDK and local modules.

`npm run test:integration` (`node --test tests-integration/`) runs opt-in tests against the installed Copilot CLI with the real SDK: `tool-permissions.test.cjs` creates sessions with the plugin's session policy and checks that shell, write, read and URL tool requests are rejected and have no effect, and reports tools that ran without a permission request. They need `copilot login` and network access, use premium requests, take a few minutes, and skip when the CLI is missing or signed out. They are not part of `npm test` or CI.
