# Tasks

## 1. Single, serialized write path

- [x] 1.1 Add `updateData(apply)` to `CopilotPlugin` in `src/main.ts` as described in design.md, and make `saveSettings()` use it; verify `npx tsc --noEmit` passes
- [x] 1.2 Add `saveChatSettings(settings)` to `CopilotPlugin` and change `CopilotChatView.saveSettings` (`src/chatView.ts`) to call it instead of `loadData`/`saveData`; verify `grep -n "saveData\|loadData" src/chatView.ts` shows only the load in `loadSettings`
- [x] 1.3 Add `tests/plugin-data.test.cjs` with an in-memory `loadData`/`saveData`, covering: a plugin options save keeps an existing `chatSettings`; a chat save keeps existing plugin options; a chat save and an options save started before either finishes are both in the final data; a failed write rejects its caller and the next write still runs; verify `npm test` passes
- [x] 1.4 Run `npm test` and `npm run build:release`; both pass

## 2. Docs and manual check

- [x] 2.1 Update `docs/architecture.md` with one line under Key patterns: all writes to the plugin data file go through `updateData`, chat history lives under `chatSettings`; verify the line is present
- [x] 2.2 Manual check in the dev vault: create a conversation, close the chat view, toggle "Use custom CLI path" in settings, restart Obsidian, open chat; verify the conversation is still there and `data.json` contains both the option and `chatSettings`
  - Run 2026-11-29 through the Obsidian CLI, vault `data-engineering-wiki-main` (`/Users/chrigu/Downloads/data-engineering-wiki-main`, the `copy-to-obsidian.sh` target). Deviation from the steps above: AGENTS.md forbids changing plugin settings through `eval`, so instead of toggling "Use custom CLI path" the check called `saveSettings()` with the current options unchanged (the same write that dropped `chatSettings` before the fix), and instead of restarting Obsidian it reloaded the plugin (`plugin:reload`, which reads `data.json` from disk again).
    - Before: `npm run build`, `plugin:reload id=copilot-agents`, `dev:errors` clean. `data.json` held only `chatSettings` (5 conversations, 36 messages, current thread `1795907344988`); the plugin options had never been saved.
    - Closed the chat view (`app.workspace.detachLeavesOfType('copilot-chat')`); `data.json` unchanged.
    - `eval` `app.plugins.plugins['copilot-agents'].saveSettings()` → "saved". `data.json` then held the options (`defaultModel: auto`, `cliPathOverride: false`, `cliPath: ""`, 8 actions) and `chatSettings` with the same content as before (hash of the chat section unchanged, 5 conversations, 36 messages). Before the fix this write would have left only the options.
    - `plugin:reload`, `command copilot-agents:open-copilot-chat`: the view loaded 5 conversations, restored current thread `1795907344988`, and showed its 18 messages. `dev:errors` clean. **Passed.**
- [x] 2.3 Run `npm test` and `npm run build:release`; both pass
