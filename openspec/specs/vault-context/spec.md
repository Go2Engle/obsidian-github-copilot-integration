# vault-context Specification

## Purpose

Adds notes from the vault to chat prompts as context: the active note, and a selection the user sends to the chat, so the model can answer about the user's own notes.

## Requirements

### Requirement: The active note goes with a chat message
When note context is on (today it always is) and a note is active in the workspace, a chat message SHALL carry the active note's name and content ahead of the user's text. A note that stays active while the chat has focus SHALL still count as active. Without an active note, or when the note cannot be read, the message SHALL be sent without it.

#### Scenario: Ask about the open note
- **GIVEN** the note "Meeting notes" is open in the editor
- **WHEN** the user clicks into the chat and sends "Summarize this note"
- **THEN** Copilot receives the name and content of "Meeting notes" followed by "Summarize this note"

#### Scenario: No note open
- **GIVEN** no note is open
- **WHEN** the user sends a chat message
- **THEN** Copilot receives only the user's message

### Requirement: The chat shows the note it sends as context
The chat toolbar SHALL show the name of the active note that a message would carry, update it when the user opens another note or edits a note, and show nothing when no note is active.

#### Scenario: Switch notes
- **GIVEN** the chat is open and the toolbar shows "Meeting notes"
- **WHEN** the user opens the note "Ideas"
- **THEN** the toolbar shows "Ideas"

#### Scenario: All notes closed
- **WHEN** the user closes every note
- **THEN** the toolbar shows no note name

### Requirement: Selected text can be sent to the chat
When text is selected in a note, the editor's context menu SHALL offer "Send to Copilot Chat". Choosing it SHALL open or focus the chat, show a chip above the input with the source note's name and the start of the selected text, and put the focus into the chat input. A second selection sent this way SHALL replace the first. Without a selection the menu item SHALL NOT be shown.

#### Scenario: Send a selection with the chat closed
- **GIVEN** no chat view is open and the user selected a paragraph in "Meeting notes"
- **WHEN** the user right-clicks and chooses "Send to Copilot Chat"
- **THEN** the chat opens with a chip naming "Meeting notes" and showing the start of the paragraph, and the input has the focus

#### Scenario: No selection
- **WHEN** the user right-clicks in a note without selecting text
- **THEN** the context menu has no "Send to Copilot Chat" item

### Requirement: The selection chip goes with the next message
The next message the user sends SHALL carry the chip's selected text and its note's name, after the active note and ahead of the user's text, and the chip SHALL then disappear. Dismissing the chip with its close button SHALL remove it without sending anything. When nothing is sent because Copilot is not connected, the chip SHALL stay.

#### Scenario: Ask about a selection
- **GIVEN** a chip holds a selected paragraph from "Meeting notes"
- **WHEN** the user sends "Rewrite this more briefly"
- **THEN** Copilot receives the paragraph with the note's name, followed by "Rewrite this more briefly"
- **AND** the chip disappears, and the following message carries no selection

#### Scenario: Dismiss the chip
- **GIVEN** a chip holds a selection
- **WHEN** the user clicks the chip's close button and then sends a message
- **THEN** the message carries no selection

### Requirement: Context is sent but not shown or saved
The user's message SHALL appear in the conversation, and be saved, with only the text the user typed. The note content and the selection sent as context SHALL NOT be shown in the conversation or saved with it.

#### Scenario: Message with note and selection
- **GIVEN** a note is active and a chip holds a selection
- **WHEN** the user sends "Explain this"
- **THEN** the conversation shows the user's message as "Explain this"
- **AND** the saved conversation holds "Explain this" and neither the note content nor the selection
