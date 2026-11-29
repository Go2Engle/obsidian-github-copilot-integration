# Proposal

## Why

The `conversation-history` and `editor-actions` refactors in M0, and the `vault-context` and `chat-controls` changes in M1, will move the rest of `src/chatView.ts` and the action code in `src/main.ts`. Before they start, the behaviour these inherited capabilities have today needs to be written down as specs, so each refactor has a contract to preserve and a reviewer can tell an intended change from an accidental one. This is part 2 of 2 of the baseline from `docs/product-spec.md` (Capability breakdown, "How to apply this in OpenSpec"); part 1 is `openspec/changes/archive/2026-11-29-baseline-settings-runtime-chat/`.

## What Changes

- Adds baseline requirements that describe current, user-visible behaviour for `conversation-history`, `vault-context`, `editor-actions` and the existing part of `chat-controls`.
- Requirements already in `openspec/specs/` (from part 1 and the archived fix changes) are not repeated.
- Known bugs and gaps are listed below and are **not** requirements.
- No code, test or build changes.

Out of scope:
- Part 1 capabilities: `plugin-settings`, `runtime-connection`, `chat-session`. Where part 2 behaviour borders on them (one session per conversation, the conversation's model, the chat default model, saving on every option change, the turn time limit and cancel), the existing requirements stand and are not reworded.
- `chat-controls` beyond the Copy and Insert buttons on chat replies. Edit and resend, regenerate and deleting a message do not exist yet.
- Any code change, including the fixes for the gaps below.
- Moving code into the ADR 0011 structure (`src/core`, `src/adapters`, `src/ui`).
- Capabilities that do not exist yet (`diagnostics-logging`, `custom-agents`, `mcp-servers`, `semantic-context`, `vault-tools`, `tool-permissions` beyond what is specced).

Settings and logging: no settings are added or changed, and no log output changes. The baseline records the existing settings `defaultModel` and `actions` (editor-actions). `conversation-history`, `vault-context` and `chat-controls` own no setting that the user can change today. The hidden note-context flag in the chat data is not specced (see Review decisions).

## Capabilities

### New Capabilities
- `conversation-history`: saving conversations with the plugin data, reopening the current conversation, the first conversation, and starting a new conversation.
- `vault-context`: the active note as chat context, the context indicator, "Send to Copilot Chat" and the selection chip, and keeping context out of the shown and saved messages.
- `chat-controls`: the Copy and Insert buttons on completed chat replies.

### Modified Capabilities
- `editor-actions`: adds the baseline for the `actions` and `defaultModel` settings, built-in and custom actions, built-in actions added by an update, the action palette and action commands, what an action sends and in which session, the streaming preview, append and replace results, the inline diff review, the tracked selection, and inline edit. The existing time-limit, cancel and failure requirements stay unchanged.

## Known gaps

Current behaviour that is a bug or a gap against the product spec. None of it is a requirement. IDs refer to `docs/reviews/2026-11-28-codebase-review.md`; "—" means not in the review. Later changes follow the review's M0 order (section 5) and the product-spec build order: `plugin-settings`, then `conversation-history` and `editor-actions` in M0, `chat-controls` and `vault-context` in M1.

| ID | Capability | Current behaviour | Fixed by |
| --- | --- | --- | --- |
| F14 | conversation-history | Conversations can only be created: there is no list, switch, rename or delete. Each new conversation is added to the saved data forever, so the data grows without bound and earlier conversations are unreachable from the UI. | conversation-history |
| F14 | conversation-history | A save while a reply streams (model change, chat view closed, plugin unload) stores the reply as still streaming. After a restart it shows as plain text without Markdown and without Copy and Insert. | conversation-history (clear the flag on load) |
| F18 | conversation-history | Chat sessions are neither resumed nor deleted: after a restart the conversation is shown, but its next message starts a new session that does not know the earlier turns (part 1 gap), and the old session stays in the CLI's session store with its prompt text. Whether a saved conversation resumes its session or its session is deleted is not decided. | conversation-history (decides resume vs delete, with chat-session) |
| F2 (rest) | conversation-history | Each open chat view loads its own copy of the conversations and its own current conversation; with two chat views the last save wins and can drop a conversation the other view created. | plugin-settings (one store), conversation-history |
| — | conversation-history | Starting a new conversation while a reply streams hides that reply: it keeps running, is saved into the earlier, now unreachable conversation, and the button stays Stop until it ends. | conversation-history |
| — | conversation-history | When the saved current conversation does not match any saved conversation, the chat shows no messages and sending reports that there is no active conversation, until the user starts a new one. | conversation-history (with plugin-settings validation) |
| F15 | vault-context | The full content of the active note goes with every chat message: no size limit, no way to turn it off in the UI (a hidden flag in the chat data, on by default), and it is repeated on every turn of the same session, so token use keeps growing. Code to attach a fixed note to a conversation exists but is not reachable from the UI. | vault-context |
| — | vault-context | Any active file is read as text and sent, not only Markdown notes (for example a canvas or a PDF open in the main area). Not verified in Obsidian. | vault-context |
| — | vault-context | Not verified: "Send to Copilot Chat" with a chat view that Obsidian has not loaded yet (a deferred sidebar tab after a restart). The case with the chat closed was checked in the dev vault (tasks.md, Check log). | vault-context |
| F21 | chat-controls | Insert uses the active Markdown view, but clicking the button makes the chat the active view, so it always falls back to the first open Markdown leaf, not the last active one, and can insert into an unrelated note (observed in the dev vault, see design.md). | chat-controls |
| — | chat-controls | Copy and Insert also appear on cancelled and failed replies, including one that holds only the cancel or error note, and copy or insert that note with the text. | chat-controls |
| F5 | editor-actions | An action keeps the editor it started in. If another note opens in the same pane while it streams, the result can land in that note. Needs a manual repro. | editor-actions |
| F17 | editor-actions | Deleted built-in actions come back on the next load (matched by name). Action commands are registered once at load, so adding, renaming or deleting an action needs a reload, and a deleted action's command still runs it. Two actions with the same name get the same command id. | editor-actions |
| F19 | editor-actions | Escape anywhere in the main window cancels every running action (for example when closing a modal), except while a diff review is open. While a diff is shown, Tab or Enter anywhere in the window accept it, including Enter in the chat input. Two replace reviews at once break each other. | editor-actions |
| — | editor-actions | A palette action or action command run without a selection sends only its prompt, so built-in actions such as summarizing have no text to work on; a replace-mode action then inserts below the cursor line instead of showing a diff. (Inline edit without a selection is baseline.) | editor-actions |
| F20 | editor-actions | In append mode, and in every streaming preview, the first occurrence of the selected text is removed from the reply, which can delete legitimate output. | editor-actions |
| — | editor-actions | Edits made in the note while a diff review is open are not tracked: Keep replaces the range the selection had when the review opened, which may no longer be the reviewed text. | editor-actions |
| — | editor-actions | A completed reply that is empty after trimming changes nothing and shows no notice. | editor-actions |
| — | editor-actions | Reconnect cancels running chat turns but not running actions or inline edits; those fail when the old CLI stops (part 1 gap). | editor-actions |
| F18 | editor-actions | An action's session is only detached after the turn, never deleted: each action leaves a session with the selected text in the CLI's session store. | editor-actions (decides retention) |

Notes without behaviour (F22 build patches, F24 CI, F25 dead code, including the unused attach code from F15) are left to the change that touches the code. F16 (two default-model settings) is a part 1 gap owned by `plugin-settings`; this change only records what `defaultModel` does for actions.

## Review decisions

Answers from the review on 2026-11-29; the specs follow them.

- **Note context (F15):** the requirement describes a message carrying the active note's name and content "when note context is on (today it always is)". How much of the note is sent and whether it repeats on every turn are left out. The hidden flag in the chat data is not specced; it becomes a real setting in the `vault-context` change.
- **Notices:** as in part 1, pure success or confirmation notices (new conversation started, copied, inserted, action done, change undone) are not requirements. Notices that report a problem (client not initialized, no note open) stay.
- **New built-in actions after an update** are baseline ("Built-in actions added by an update appear without the user adding them"). Deleted built-ins coming back stays gap F17.
- **Action without a selection:** sending only the instruction is baseline for inline edit only. For palette actions and action commands it is a gap (see Known gaps).
- **"Send to Copilot Chat" with a deferred chat tab** is listed as not verified in Known gaps, to be checked by the `vault-context` change.

## Questions for review

None open.

## Impact

- New: `openspec/specs/conversation-history/spec.md`, `openspec/specs/vault-context/spec.md`, `openspec/specs/chat-controls/spec.md` (on archive).
- Extended: `openspec/specs/editor-actions/spec.md` (on archive).
- No change to `src/`, `tests/`, `build.js`, `docs/architecture.md` or settings data.
