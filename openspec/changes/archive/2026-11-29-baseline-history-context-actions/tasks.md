# Tasks

Spec-only change: no implementation tasks. Nothing in `src/`, `tests/` or the build changes.

## 1. Check the specs against the code

- [x] 1.1 For each `conversation-history` requirement, open the code locations in the design.md evidence table and confirm every scenario matches what the code does; fix the spec, not the code, where they differ
- [x] 1.2 Same for each `vault-context` requirement
- [x] 1.3 Same for each `chat-controls` requirement
- [x] 1.4 Same for each added `editor-actions` requirement
- [x] 1.5 Confirm no added requirement repeats or rewords one already in `openspec/specs/` (`openspec show editor-actions --type spec`, `openspec show chat-session --type spec`, `openspec show plugin-settings --type spec`, `openspec show tool-permissions --type spec`), no existing requirement is contradicted by the current code, and none describes a gap from the proposal's Known gaps table
- [x] 1.6 Repeat the two dev-vault observations (see Check log) and confirm they still hold
- [x] 1.7 Confirm the capability table in `docs/product-spec.md` still matches the scope used here (no product-spec change expected)

## 2. Validate

- [x] 2.1 `openspec validate baseline-history-context-actions --strict` passes
- [x] 2.2 `npm test` passes (nothing changed; same result as before the change)
- [x] 2.3 `npm run build:release` passes (nothing changed)
- [x] 2.4 `git status` shows changes only under `openspec/changes/baseline-history-context-actions/`
- [x] 2.5 Run the verify workflow (`openspec-verify-change`); any "requirement not found" is fixed in the spec

## Workflow follow-up

- The human reviewed the specs on 2026-11-29; the answers are folded in (proposal, Review decisions). Any further review answer is folded in with `openspec-update-change`, and verify runs again.
- Archive only after that review, with verify reporting no critical issues and every warning fixed or accepted by the human.

## Check log

- 2026-11-29, task 1: each scenario re-read against the code at bfc1d2f. Spec fix: the action session is closed once the reply has ended, before the diff review or insertion (`src/main.ts:743-754`), not after the result is applied. No existing requirement in `openspec/specs/` is contradicted by the code; the existing `editor-actions` requirements (time limit, cancel, failure) match `src/main.ts:703-808`.
- 2026-11-29, task 1.6, dev vault (`data-engineering-wiki-main`, confirmed with `obsidian eval code="app.vault.getName()"`): with a note open and the chat leaf focused through `workspace.setActiveLeaf(chatLeaf, {focus: true})`, `obsidian eval` reported `workspace.getActiveFile()` = the last opened note and `workspace.activeLeaf.view.getViewType()` = `copilot-chat`. This supports "a note that stays active while the chat has focus still counts as active" (vault-context) and the F21 mechanism (Insert finds no active Markdown view). Repeat: open a note, run the eval `const ws=app.workspace; ws.setActiveLeaf(ws.getLeavesOfType('copilot-chat')[0],{focus:true}); JSON.stringify({file: ws.getActiveFile()?.path, active: ws.activeLeaf?.view?.getViewType()})`; expected: the note's path and `copilot-chat`.
- 2026-11-29, task 1.6, dev vault, "Send a selection with the chat closed": closed every chat leaf, then ran `const p=app.plugins.plugins['copilot-agents']; await p.sendSelectionToChat('hello selection text', {file:{basename:'Probe note'}})` through `obsidian eval`. Result: a chat view opened, the chip was visible with `"Probe note" — hello selection text`, the focus was in the chat input; clicking the chip's close button hid it. `obsidian dev:errors`: no errors. The context-menu item itself (shown only with a selection) was checked in the code only. A chat leaf that Obsidian has not loaded yet (deferred) was not checked (listed as not verified in the proposal's Known gaps).
- 2026-11-29, task 2: `openspec validate --strict` valid; `npm test` 46/46 pass; `npm run build:release` passes; `git status` shows only this change folder.
- 2026-11-29, task 2.5: verify run. 25/25 requirements found in the code (conversation-history 4, vault-context 5, chat-controls 3, editor-actions 13 added); no critical issues; tasks 12/12. Warnings, open for the human (not accepted): (1) 21 requirements have no automated test and 4 only partial ones (design.md evidence table); this change may not add tests. (2) Two scenarios rest on dev-vault observations only: "Ask about the open note" (active note while the chat has focus) and "Send a selection with the chat closed". Not verified (no evidence to check): design adherence (no design decisions) and code pattern consistency (no code changes). Re-run after the edits to the check log: `openspec validate --strict` valid.
- 2026-11-29, review revision (via `openspec-update-change`): the vault-context note requirement now reads "when note context is on (today it always is)" and leaves out how much of the note is sent and whether it repeats (F15); the hidden flag is not specced. Success and confirmation notices removed from requirements and scenarios (new conversation, copied, inserted, action done, change undone); problem notices kept. Added "Built-in actions added by an update appear without the user adding them" (`src/main.ts:817-827`). "Only the prompt without a selection" is now limited to inline edit (new scenario "Replace mode without a selection"); for palette actions and commands it is a gap row, and the "Replace action without a selection" scenario was removed. Gap row added for the deferred chat tab (not verified). Review answers recorded under "Review decisions"; no open questions. Tasks 1.1–1.5 re-run for the changed requirements; 2.1–2.4 re-run: `openspec validate --strict` valid, `npm test` 46/46, `npm run build:release` passes, only this change folder changed.
- 2026-11-29, task 2.5 re-run: 26/26 requirements found in the code (conversation-history 4, vault-context 5, chat-controls 3, editor-actions 14 added); no critical issues; tasks 12/12. Warnings, open for the human: (1) 22 requirements have no automated test and 4 only partial ones (design.md evidence table); covered by the part 1 rule that a refactor first adds tests for the baseline requirements it touches (`openspec/config.yaml`, AGENTS.md). (2) Two scenarios rest on dev-vault observations only: "Ask about the open note" and "Send a selection with the chat closed". Not verified (no evidence to check): design adherence (no design decisions) and code pattern consistency (no code changes).

## Accepted warnings

- **Untested baseline requirements** (verify, 2026-11-29): 22 requirements have no automated test and 4 have only partial ones (design.md evidence table). Accepted by the human. Reason: as in part 1, this change only records current behaviour and may not change `tests/`; the tasks rule in `openspec/config.yaml` ("A change that refactors code covered by baseline requirements first adds tests for the requirements it touches, against the current code, before moving code") covers them.
- **Scenarios verified only by dev-vault checks** (verify, 2026-11-29): "Ask about the open note" (the note stays active while the chat has focus) and "Send a selection with the chat closed", verified by the Obsidian CLI checks in the Check log above. Accepted by the human. Reason: both depend on Obsidian's workspace behaviour, so a unit test with an Obsidian mock would not prove them. Condition: the `vault-context` change automates them as Obsidian CLI checks, or as end-to-end tests once wdio-obsidian-service is set up.
