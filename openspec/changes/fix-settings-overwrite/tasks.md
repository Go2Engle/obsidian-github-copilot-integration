# Tasks

## 1. Single, serialized write path

- [ ] 1.1 Add `updateData(apply)` to `CopilotPlugin` in `src/main.ts` as described in design.md, and make `saveSettings()` use it; verify `npx tsc --noEmit` passes
- [ ] 1.2 Add `saveChatSettings(settings)` to `CopilotPlugin` and change `CopilotChatView.saveSettings` (`src/chatView.ts`) to call it instead of `loadData`/`saveData`; verify `grep -n "saveData\|loadData" src/chatView.ts` shows only the load in `loadSettings`
- [ ] 1.3 Add `tests/plugin-data.test.cjs` with an in-memory `loadData`/`saveData`, covering: a plugin options save keeps an existing `chatSettings`; a chat save keeps existing plugin options; a chat save and an options save started before either finishes are both in the final data; a failed write rejects its caller and the next write still runs; verify `npm test` passes
- [ ] 1.4 Run `npm test` and `npm run build:release`; both pass

## 2. Docs and manual check

- [ ] 2.1 Update `docs/architecture.md` with one line under Key patterns: all writes to the plugin data file go through `updateData`, chat history lives under `chatSettings`; verify the line is present
- [ ] 2.2 Manual check in the dev vault: create a conversation, close the chat view, toggle "Use custom CLI path" in settings, restart Obsidian, open chat; verify the conversation is still there and `data.json` contains both the option and `chatSettings`
- [ ] 2.3 Run `npm test` and `npm run build:release`; both pass
