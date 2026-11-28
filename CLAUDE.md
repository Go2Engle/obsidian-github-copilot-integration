# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Obsidian plugin that integrates GitHub Copilot for AI-powered text generation. Desktop-only. Uses the `@microsoft/copilot-sdk` (v2; formerly `@github/copilot-sdk`) to communicate with a locally-installed Copilot CLI, streaming responses into the editor via CodeMirror 6 decorations.

## Build Commands

```bash
npm install              # Install dependencies
npm run build            # Build + copy to local Obsidian vault (requires copy-to-obsidian.sh)
npm run build:release    # Production build only (used by CI)
npm run dev              # Watch mode with auto-copy to vault
```

Build uses esbuild (`build.js`): entry `src/main.ts` → `dist/main.js` (CommonJS, ES2018 target). External deps not bundled: `obsidian`, `electron`, `@codemirror/state`, `@codemirror/view` (provided by Obsidian), and `koffi` (native FFI module used only by the SDK's experimental in-process transport, which the plugin doesn't use).

`build.js` also applies source patches to the bundled SDK and `vscode-jsonrpc` (no `process.env` fallback for the CLI environment, no `XDG_RUNTIME_DIR` read, Windows `.cmd`/`.bat` shims spawned via `cmd.exe /c`). The build fails if any patch stops matching, so check them after every SDK update.

Tests: `npm test` runs `node --test tests/` (also in CI before the release build). Tests transpile `src/*.ts` with TypeScript and replace imports with stubs (`obsidian`, the SDK, local modules); a new local import in `main.ts` or `chatView.ts` needs a stub in the test file.

## Platform Support

The plugin works on **Windows, macOS, and Linux**. Copilot CLI detection includes:
- **Windows**: winget (`%LOCALAPPDATA%\Microsoft\WinGet\Packages\GitHub.Copilot_*`), npm global, fallback to `where copilot`
- **macOS**: Homebrew (ARM/Intel), user local bin, fallback to `which copilot`
- **Linux**: Common install paths, fallback to `which copilot`

The client uses `mode: 'coding-agent'` and always a spawned connection with an explicit CLI `path` and `env`. Don't omit `runtime`: the SDK v2 default loads its native runtime in-process (needs `koffi`). Without a `path` the SDK downloads its own runtime. The SDK and CLI must speak the same protocol version (v2 SDK ↔ protocol 4, CLI ≥ 1.0.117).

SDK communication mode is platform-specific:
- **Windows**: TCP mode (`RuntimeConnection.forSpawnedTcp`) to avoid process spawning issues
- **Unix/macOS**: stdio mode (`RuntimeConnection.forSpawnedStdio`) for better performance

## Architecture

### Source Files

- **`src/main.ts`** — Plugin entry point. Contains `CopilotPlugin` class (extends Obsidian `Plugin`), settings tab, action modal, and the core `executeAction()` streaming logic. Manages Copilot CLI detection, SDK client lifecycle, session creation, and text insertion. Also registers the inline edit command and right-click "Send to Copilot Chat" context menu.
- **`src/inlineEditPopup.ts`** — Floating inline edit popup UI. Positioned above the selection using `EditorView.coordsAtPos()`. Contains a text input, submit button, and append/replace mode toggle. Keyboard: Enter submits, Escape dismisses.
- **`src/chatView.ts`** — Sidebar chat panel (`ItemView`). Manages chat threads, message rendering (via `MarkdownRenderer`), streaming responses, and selection context chips. `setContextAndFocus()` accepts text from the right-click menu and shows a dismissible context chip above the input.
- **`src/chatSession.ts`** — Manages `CopilotSession` instances for chat threads. Uses a delegation pattern for `assistant.message_delta` handlers to avoid stacking on reused sessions.
- **`src/chatTypes.ts`** — Type definitions and constants for the chat system (`ChatMessage`, `ChatThread`, `CopilotChatSettings`).
- **`src/spinnerPlugin.ts`** — CM6 ViewPlugin that renders animated spinner and streaming text preview as editor decorations. `LoaderWidget` (braille spinner) and `ContentWidget` (streamed text) are Decoration widgets.
- **`src/requestPositionTracker.ts`** — CM6 StateField that tracks cursor/selection ranges through document changes. Uses StateEffects to register, query, and release tracked ranges so insertions land at the correct position even as the document mutates during streaming.
- **`src/export.js`** — CommonJS wrapper exporting the plugin class.

### Data Flow

1. User triggers action (command palette or direct command) → `executeAction()`
2. Copilot session created with system prompt + user selection/context
3. SDK streams `assistant.message_delta` events → text chunks accumulated
4. `spinnerPlugin.processText()` updates CM6 decorations for live preview
5. On completion (or Escape abort), final text inserted as single undo step
6. Session destroyed, decorations cleared

### Key Patterns

- **Streaming preview**: Text is shown via CM6 decorations (non-destructive) during streaming, then committed as an actual editor transaction on completion.
- **Position tracking**: `requestPositionTracker` maps selection ranges through concurrent document changes so the final insertion targets the correct location.
- **Abort handling**: AbortController + Escape keydown listener. All in-flight requests tracked in array for cleanup on plugin unload.
- **Action system**: Actions are `{name, icon, system, prompt, replaceSelection}` objects. Eight defaults provided; users can add custom actions in settings. Each action registers as both a palette item and a standalone Obsidian command.
- **Inline edit**: Floating popup (`InlineEditPopup`) triggered by command, positioned above the selection. User types instructions, chooses append/replace mode, and the result streams via `executeAction()`. Reuses the full streaming/decoration infrastructure.
- **Chat context injection**: Right-click "Send to Copilot Chat" stores selected text as `pendingSelectionContext`, shown as a dismissible chip. The context is injected into the prompt via `buildPromptWithContext()` when the user sends their message.
- **Session event delegation**: Chat sessions register a single `assistant.message_delta` handler that delegates to a replaceable `_currentDeltaHandler`, preventing handler stacking on reused sessions.

## Release Process

GitHub Actions workflow (`.github/workflows/main.yml`) runs on pushes to `main` or `release/**` that change `package.json` or `manifest.json`. It reads the version from `manifest.json`, builds with `npm run build:release`, creates the git tag itself, and uploads `dist/main.js`, `manifest.json`, `styles.css`. Existing tags are skipped.

- **Final releases** (`1.5.0`): from `main` only, created as a draft to review and publish.
- **Release candidates** (`1.5.0-rc.1`, `1.5.0-rc.2`, …; also `-dev.N`): from a `release/x.y` branch, published immediately as a GitHub pre-release. Testers install them via BRAT; Obsidian's built-in updater ignores them. The workflow fails if a pre-release version reaches `main`, and skips non-pre-release versions on release branches.
- Bump `manifest.json` and `package.json` together; use a new RC number for every build.

## Local Development Setup

Copy `copy-to-obsidian.sh.sample` to `copy-to-obsidian.sh` and edit the vault path. This script copies build artifacts into your Obsidian plugins folder. Then use `npm run dev` for watch mode.

## Spec-Driven Workflow (OpenSpec)

Changes are planned and built with OpenSpec. Product goals, the capability list and the build order are in `docs/product-spec.md`; project rules for artifacts are in `openspec/config.yaml`.

- Specs live in `openspec/specs/<capability>/spec.md`, one per capability, named as in the product spec.
- Work happens in changes under `openspec/changes/<change>/` (proposal, specs, design, tasks) and is archived when done.
- Use the OpenSpec skills (`openspec-propose`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`) rather than editing specs ad hoc.
