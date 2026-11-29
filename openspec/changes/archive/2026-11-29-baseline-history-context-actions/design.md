# Design

## Context

See proposal.md (Why). This is a spec-only baseline: the requirements describe code that already exists on `release/1.5` (bfc1d2f). There is nothing to build.

## Goals / Non-Goals

**Goals:**
- Tie every added requirement to the code that implements it and to a test, where one exists, so a reviewer can check the baseline against the code.
- Record the exact current values (built-in actions, the new-action defaults, the inline edit system prompt, the prompt layout for note and selection context) that the requirements describe only as behaviour, for the refactors that must keep or deliberately change them.

**Non-Goals:**
- Design decisions. A spec-only change makes none: no code moves, no ports or folders are added, and no ADR is needed.
- New tests. Requirements without a test are marked "none"; the refactor changes that touch the code add them (`openspec/config.yaml`, tasks rule).

## Decisions

None (spec-only change).

## Evidence

Line numbers refer to bfc1d2f. "none" means no automated test covers the requirement today. Tests are under `tests/`.

### conversation-history

| Requirement | Code location | Existing test |
| --- | --- | --- |
| A conversation is saved when a reply ends | `src/chatView.ts:544-550` (final message, save at `:550`, also after a failed or cancelled turn), `src/chatView.ts:92-94` (save on close), `src/main.ts:835-837` (stored under the chat data key), `src/chatTypes.ts:7-29` (what is stored) | `plugin-data.test.cjs:75` (the view's save path only; not the save after a reply) |
| The chat reopens the current conversation | `src/chatView.ts:62-75` (load, restore at `:72-75`), `src/chatView.ts:673-678`, `src/chatView.ts:302-358` (user text plain at `:349-350`, completed replies as Markdown at `:334-342`) | none |
| The first chat starts a conversation | `src/chatView.ts:70-71`, `src/chatView.ts:282-300` (notice at `:299`, save at `:297`) | none |
| The user starts a new conversation | `src/chatView.ts:113-119` (button), `src/chatView.ts:282-300` (appended at `:291`, earlier conversations kept) | none |

### vault-context

| Requirement | Code location | Existing test |
| --- | --- | --- |
| The active note goes with a chat message | `src/chatView.ts:515`, `src/chatView.ts:587-624` (note at `:597-611`, read error ignored at `:607-609`, order at `:619-621`). Active note while the chat has focus: observed in the dev vault on 2026-11-29 (`obsidian eval`: with the chat leaf active, `workspace.getActiveFile()` still returned the last note) | none |
| The chat shows the note it sends as context | `src/chatView.ts:121-123`, `src/chatView.ts:225-251`, `src/chatView.ts:77-89` (`file-open`, `editor-change`) | none |
| Selected text can be sent to the chat | `src/main.ts:377-392` (menu item only with a selection, `:380-381`), `src/main.ts:618-627` (open chat, note name), `src/chatView.ts:640-663` (chip, replaced on a second send) | none (closed-chat scenario observed in the dev vault, tasks.md Check log) |
| The selection chip goes with the next message | `src/chatView.ts:462-469` (chip cleared only after the connection check), `src/chatView.ts:613-616`, `src/chatView.ts:660-671` (dismiss) | none |
| Context is sent but not shown or saved | `src/chatView.ts:478-488` (the stored and shown message holds the typed text), `src/chatView.ts:515` (context added only to the prompt sent) | none (`chat-turns.test.cjs` asserts reply text only) |

### chat-controls

| Requirement | Code location | Existing test |
| --- | --- | --- |
| A completed reply offers Copy and Insert | `src/chatView.ts:330-348` (not while streaming; restored replies), `src/chatView.ts:430-440` (added when a reply becomes final) | none |
| Copy puts the reply on the clipboard | `src/chatView.ts:363-372` | none |
| Insert puts the reply into an open note | `src/chatView.ts:374-408` (target lookup at `:386-394` is gap F21: the dev vault showed that the chat leaf is the active leaf while the chat has focus, so `getActiveViewOfType(MarkdownView)` finds no Markdown view and the first Markdown leaf is used; inserted as `\n` + text + `\n` at `:405`) | none |

### editor-actions

| Requirement | Code location | Existing test |
| --- | --- | --- |
| Actions are configured in the actions setting | `src/main.ts:132-139`, `src/main.ts:196-260`, `src/main.ts:165-177` (validation, see plugin-settings), `src/main.ts:1061` (mode off when not set) | none |
| Built-in actions added by an update appear without the user adding them | `src/main.ts:817-827` (built-ins missing from the saved list, matched by name, are appended after it; the same step brings deleted built-ins back, gap F17) | none |
| The user adds, edits and deletes actions in the settings tab | `src/main.ts:1017-1118` (Delete `:1028-1036`, fields `:1038-1100`, Add `:1103-1118`); the palette reads the live list at `src/main.ts:362` | none |
| The default model applies to actions without their own model | `src/main.ts:255-257`, `src/main.ts:179-181`, `src/main.ts:706`, `src/main.ts:589`, `src/main.ts:1003-1015`, `src/main.ts:876-896` (not-in-catalog value kept at `:890-892`), `src/main.ts:1067-1078` ("Use default model") | `model-catalog.test.cjs:217` (sets `defaultModel`; the model is not asserted) |
| The action palette runs an action on the current note | `src/main.ts:262-286`, `src/main.ts:357-366` | none |
| Each action is also a command | `src/main.ts:629-638`, `src/main.ts:395` (once at load, gap F17) | none |
| An action runs in its own session | `src/main.ts:700-730` (request at `:724`), `src/main.ts:743-754` (disconnected in `finally`, before the result is applied) | `chat-turns.test.cjs:306` (session disconnected); `model-catalog.test.cjs:217` (session options) |
| Without a connection an action sends nothing | `src/main.ts:641-644` | none |
| A running action shows a streaming preview | `src/main.ts:679-698`, `src/spinnerPlugin.ts:84-140` (indicator, then text widget; decorations, not document text) | none |
| Append mode inserts the result below the selection | `src/main.ts:759-763`, `src/main.ts:792-803`, `src/main.ts:811-815` (trim and line breaks; the removal at `:814` is gap F20) | `chat-turns.test.cjs:306` (text inserted; position not asserted) |
| Replace mode asks the user to keep or undo the change | `src/main.ts:773-791`, `src/inlineDiffView.ts:122-171` (Tab/Enter keep, Escape undo at `:146-156`; buttons at `:49-61`) | none |
| The result follows edits made while the action runs | `src/main.ts:665-677`, `src/main.ts:764-771`, `src/requestPositionTracker.ts:18-29`, `:74-96` | none |
| Inline edit asks for an instruction at the selection | `src/main.ts:368-375`, `src/main.ts:569-616`, `src/inlineEditPopup.ts:12-142` (Append preselected `:12`, model list `:74-88`, Enter/Escape `:96-107`, blank ignored `:137-141`; Escape stops propagation, so the global cancel handler at `src/main.ts:305-311` does not run) | none |
| Inline edit runs like an action | `src/main.ts:590-606` (system prompt `:597-601`); without a selection: only the instruction is sent (`src/main.ts:724`), and Replace falls through to the insert path (`src/main.ts:773`, `:792-803`). The same code serves palette actions and commands, where it is a gap (proposal, Known gaps) | none |

## Current values

The specs describe these as behaviour. The exact values at bfc1d2f are recorded here for review and for the changes that touch them.

### Built-in actions (`src/main.ts:196-253`)

| Name | Icon | Mode |
| --- | --- | --- |
| General help | 🪄 | replace |
| Continue writing | ✍️ | append |
| Summarize | 🍭 | append |
| Fix spelling and grammar | 📖 | replace |
| Find action items | ✅ | append |
| Rewrite selection | 🔄 | replace |
| Generate code | 💻 | append |
| Plan | 🧠 | append |

None has its own model. Each has its own prompt; all but "General help" use the same generic system prompt ("You are an AI assistant that follows instruction extremely well. Help as much as you can.").

### New action from "Add action" (`src/main.ts:1108-1114`)

Name "New Action", icon 🧠, the generic system prompt above, empty prompt, append mode, no model.

### Settings keys (editor-actions)

`actions` (list; entry fields `name`, `icon`, `system`, `prompt`, optional `replaceSelection`, optional `model`) and `defaultModel` (string, default `auto`; an empty saved value falls back to `auto`, `src/main.ts:179-181`, and choosing an empty value in the tab stores `auto`, `src/main.ts:1012`). Command ids are `copilot-` plus the lower-cased name with every run of other characters replaced by `-` (`src/main.ts:631`).

### Inline edit system prompt (`src/main.ts:597-601`)

Three lines: the model edits text inline and outputs raw content only; code goes in a fenced block with the language; no introduction, explanation or commentary.

### Prompt layout for chat context (`src/chatView.ts:597-621`)

When context is present, the prompt sent is: the active note as `Full document:` with the note's basename and its content in triple quotes; then the selection as `Referenced selection from "<note name>":` with the text in triple quotes; then `User question: ` and the typed text. Parts are separated by a blank line. Without context the typed text is sent as is. The chip preview shows the first 60 characters of the selection (`src/chatView.ts:655-657`).

### Hidden note-context flag (`src/chatTypes.ts:28`, `:35`)

`autoIncludeContext` in the chat data, default `true`, no UI. With `false`, no note is sent and the toolbar shows no note name (`src/chatView.ts:233`, `:598-599`). Not specced; it becomes a real setting in the `vault-context` change (proposal, Review decisions).

## Risks / Trade-offs

- [A requirement describes a gap as intended behaviour] → each requirement was checked against the review's findings and the gaps from part 1; aspects that touch a gap are left out of the requirement and listed in the proposal's Known gaps. Unclear cases were settled in review and are recorded in the proposal's "Review decisions".
- [Requirements without tests can drift silently during the refactors] → the evidence table marks them "none"; each refactor change adds tests for the requirements it touches before moving code.
- [Two observations rest on one manual check in the dev vault] → the active-note and Insert-target observations are recorded with the command used, so they can be repeated (tasks.md, Check log).
- [Line numbers go stale after the next commit] → they are pinned to bfc1d2f and only serve this review.
