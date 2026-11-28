# Proposal

## Why

Two writers share the plugin's data file. The plugin settings save (`src/main.ts:795-797`) writes only the plugin options and drops the `chatSettings` section that the chat view writes (`src/chatView.ts:654-657`). Any edit in the settings tab removes every saved conversation from disk; it comes back only if an open chat view happens to save again before Obsidian quits. Both saves also read and write the whole file without coordination, so two saves close together can lose one of them (review finding F2, `docs/reviews/2026-11-28-codebase-review.md`). This is silent data loss and should be fixed before the `plugin-settings` refactor.

## What Changes

- Saving the plugin options keeps the saved conversations, and saving conversations keeps the plugin options.
- All writes to the plugin's data file go through one path that applies them in order, so a save that starts while another is running is not lost.
- No change to what is stored or to the file's format: plugin options stay at the top level and conversations stay under `chatSettings`.

Out of scope:
- The full `plugin-settings` store: validation of the chat section, a settings version and migration, change events, the settings tab structure (review F16).
- Several chat views open at once, each with its own copy of the conversations (last write still wins between them; review F2, second half).
- Recovering conversations already lost.
- The other review findings.

Settings and logging: no settings are added or changed. No log output changes.

## Capabilities

### New Capabilities
- `plugin-settings`: the rule that saving one part of the plugin's data never removes or overwrites another part. The baseline change adds the existing settings behaviour to this spec separately.

### Modified Capabilities
- None. No main specs exist yet.

## Impact

- Code: `src/main.ts` (`saveSettings`, a new serialized write method), `src/chatView.ts` (`saveSettings` calls the plugin's write method instead of `loadData`/`saveData`).
- Data: `data.json` keeps its current shape; no migration.
- Tests: new tests in `tests/` for both save orders and for overlapping saves.
- Docs: `docs/architecture.md` (one line on how plugin data is written).
