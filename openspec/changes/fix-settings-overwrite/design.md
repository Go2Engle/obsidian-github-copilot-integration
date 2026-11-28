# Design

## Context

See proposal.md (Why). Obsidian gives a plugin one data file (`loadData`/`saveData`, whole-object read and write). Today:

- `CopilotPlugin.saveSettings` calls `saveData(this.settings)`, which replaces the file with the four plugin options (`src/main.ts:795-797`). It is called from 13 places in the settings tab.
- `CopilotChatView.saveSettings` calls `loadData()`, spreads it and calls `saveData({ ...data, chatSettings })` (`src/chatView.ts:654-657`). It is called from six places, several of them fire-and-forget (`void this.saveSettings()`).
- `CopilotPlugin.loadSettings` ignores `chatSettings`; `CopilotChatView.loadSettings` reads only `chatSettings`. Loading is not changed by this design.

## Goals / Non-Goals

**Goals:**
- One write path for the data file that every save uses, and that applies saves one after another.
- Keep the change small; the call sites in the settings tab and chat view stay as they are.

**Non-Goals:**
- A settings store with sections, validation, versions or events. That is the `plugin-settings` change (review section 5, step 2), which will replace this write path.
- Coordinating several chat views.

## Decisions

### A serialized `updateData` on the plugin

`CopilotPlugin` gets `updateData(apply: (data: Record<string, unknown>) => Record<string, unknown>): Promise<void>`. It chains each call onto a private promise: wait for the previous write, `loadData()` (an empty object if the file is empty or not an object), `saveData(apply(data))`. A failed write rejects that caller's promise but does not block later writes (the chain continues from a settled promise).

- `saveSettings()` becomes `updateData((data) => ({ ...data, ...this.settings }))`: the plugin options are written on top of whatever else is stored, so `chatSettings` survives.
- A new `saveChatSettings(settings)` becomes `updateData((data) => ({ ...data, chatSettings: settings }))`, and `CopilotChatView.saveSettings` calls it instead of `loadData`/`saveData`.

The `apply` function runs when the write actually happens, not when it is queued, so each write uses the latest saved file and the current in-memory state. The in-memory objects are passed by reference, so the last write in a burst always holds the newest state.

Alternatives:
- Keep the full data object in memory on the plugin and write it whole, without re-reading. Simpler at runtime, but it means moving chat loading into the plugin too, which is the `plugin-settings` refactor. Not for a bug fix.
- Only change `saveSettings` to spread `loadData()` first. Fixes the common case, but two saves that overlap (a fire-and-forget chat save while a settings toggle saves) can still drop one. The queue costs a few lines more.
- Debounce saves. Changes timing, so a quit right after a change could lose it.

No ADR: the write path is internal to `plugin-settings` and is replaced by that capability's store in M0.

### Testability

`updateData` only uses `this.loadData`/`this.saveData`, so tests create the plugin with `Object.create(Plugin.prototype)` (as `tests/model-catalog.test.cjs` does) and give it an in-memory `loadData`/`saveData` with controllable delays. `CopilotChatView.saveSettings` is tested the same way through the plugin stub.

## Risks / Trade-offs

- [A plugin option with the same key as `chatSettings`] → none exists; `parseSettings` builds only the four known keys.
- [Data already saved without `chatSettings`] → stays without it; nothing to recover.
- [Writes are now strictly one after another, so a slow disk delays later saves slightly] → saves are small and rare compared with typing.

## Migration Plan

No data migration; the file format is unchanged. Rollback is reverting the change.
