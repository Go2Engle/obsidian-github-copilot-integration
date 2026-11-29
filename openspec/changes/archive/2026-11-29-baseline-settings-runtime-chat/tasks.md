# Tasks

Spec-only change: no implementation tasks. Nothing in `src/`, `tests/` or the build changes.

## 1. Check the specs against the code

- [x] 1.1 For each `runtime-connection` requirement, open the code locations in the design.md evidence table and confirm every scenario matches what the code does; fix the spec, not the code, where they differ
- [x] 1.2 Same for each `plugin-settings` requirement
- [x] 1.3 Same for each `chat-session` requirement
- [x] 1.4 Confirm no added requirement repeats or rewords one already in `openspec/specs/` (`openspec show plugin-settings --type spec`, `openspec show chat-session --type spec`) and none describes a gap from the proposal's Known gaps table
- [x] 1.5 Confirm the capability table in `docs/product-spec.md` still matches the scope used here (no product-spec change expected)

## 2. Validate

- [x] 2.1 `openspec validate baseline-settings-runtime-chat --strict` passes
- [x] 2.2 `npm test` passes (nothing changed; same result as before the change)
- [x] 2.3 `npm run build:release` passes (nothing changed)
- [x] 2.4 `git status` shows changes only under `openspec/changes/baseline-settings-runtime-chat/`
- [x] 2.5 Run the verify workflow (`openspec-verify-change`); any "requirement not found" is fixed in the spec

## Workflow follow-up

- The human reviews the specs and answers the proposal's "Questions for review"; answers are folded in with `openspec-update-change` and verify runs again.
- Archive only after that review, with verify reporting no critical issues and every warning fixed or accepted.

## Check log

- 2026-11-29, task 1: each scenario re-read against the code at d20988c. Three spec errors fixed: a failed CLI start keeps the failed client (`src/main.ts:466`), so "keeps no connection" was dropped and the behaviour added to Known gaps; built-in actions are re-added after list validation (`src/main.ts:820-826`), so the malformed-entry scenario no longer claims the exact list; the new-conversation scenario now requires a catalog that is empty or contains `auto` (picker fallback).
- 2026-11-29, task 2: `openspec validate --strict` valid; `npm test` 46/46 pass; `npm run build:release` passes; `git status` shows only this change folder.
- 2026-11-29, task 2.5: verify run. 27/27 requirements found in the code; no critical issues. Warnings: 17 requirements have no automated test and 3 only partial ones (see design.md evidence table); this change may not add tests, so the human must accept them or move them into the M0 refactor changes. The MCP scenario rests on the ADR 0010 observation only. Design adherence and code pattern consistency: not verified (no design decisions, no code changes).
- 2026-11-29, review revision (via `openspec-update-change`): CLI discovery became one behaviour requirement with one example per OS, and the exact lists moved to design.md ("CLI search order today"); the 8 s registry timeout is no longer in a requirement (F6). `~/.copilot` was removed; `COPILOT_HOME` is part of F10. Reconnect no longer states "only while the override is on" (F9). Notice texts became what they report, and the success notice was dropped. The chat default model is phrased as "today `defaultChatModel`". Three gap rows added (silent model fallback, F18, Reconnect during editor actions). Review answers recorded; no open questions. Tasks 1.1–1.4 re-run for the revised requirements; 2.1–2.4 re-run: `openspec validate --strict` valid, `npm test` 46/46, `npm run build:release` passes, only this change folder changed.
- 2026-11-29, task 2.5 re-run: 26/26 requirements found in the code; no critical issues. Warnings: (1) "Reconnect restarts the connection" says the settings tab offers Reconnect, but today it is hidden while the override is off (`src/main.ts:927`, `:990`). This is deliberate, recorded as F9, and needs human acceptance. (2) Unchanged: 17 requirements have no automated test and 3 only partial ones. (3) The MCP scenario rests on the ADR 0010 observation only. Design adherence and code pattern consistency: not verified (no design decisions, no code changes).
- 2026-11-29, final revision: the Reconnect requirement now describes only what Reconnect does when triggered; its scenarios start with "GIVEN the CLI path override is on", and when the action is shown is covered only by the F9 gap row. Concrete paths checked in every scenario: "Override with a path" (a Windows path with no OS named) and the plugin-settings "Wrong type for one option" (`/usr/local/bin/copilot` with no OS named) now describe the path instead; the remaining paths sit under scenarios that name their OS.

- 2026-11-29, task 2.5 final run: 26/26 requirements found in the code; no critical issues. Former warning 1 (Reconnect visibility) fixed in the spec. Remaining warnings: untested requirements and the MCP scenario, both accepted (see below). Not verified (no evidence to check): design adherence (no design decisions) and code pattern consistency (no code changes). `openspec validate --strict` valid, `npm test` 46/46, `npm run build:release` passes. The capability table in `docs/product-spec.md` is still accurate.
## Accepted warnings

- **Untested baseline requirements** (verify, 2026-11-29): 17 requirements have no automated test and 3 have only partial ones (design.md evidence table). Accepted by the human. Reason: this change only records current behaviour and may not change `tests/`. Condition: tests are added by the changes that refactor this code. That is now a tasks rule in `openspec/config.yaml` ("A change that refactors code covered by baseline requirements first adds tests for the requirements it touches, against the current code, before moving code") and a line in AGENTS.md (Workflow).
- **MCP scenario verified only by the run recorded in ADR 0010** ("User-level MCP server" under "The plugin uses the Copilot CLI's own login and configuration"). Accepted by the human. Reason: no automated test can run a user-level MCP server without depending on the developer's CLI configuration yet. The `mcp-servers` change adds an automated test for it. The Windows discovery (registry `PATH`) and `.cmd` shim scenarios are added to the Windows manual check due before the next final release (`openspec/changes/archive/2026-11-29-restrict-agent-tools/tasks.md`, Workflow follow-up).
