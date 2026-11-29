# chat-controls Specification

## Purpose

Message-level actions on chat messages. Today these are the Copy and Insert buttons on completed replies; editing, resending, regenerating and deleting messages are planned.

## Requirements

### Requirement: A completed reply offers Copy and Insert
A completed chat reply SHALL show a Copy button and an Insert button below it, also when the conversation is shown again after the chat reopens. A reply SHALL NOT show them while it streams.

#### Scenario: Reply completes
- **WHEN** a reply finishes streaming and completes
- **THEN** Copy and Insert appear below it

#### Scenario: Reply still streaming
- **GIVEN** a reply is streaming
- **THEN** it shows no Copy or Insert button

#### Scenario: Restored conversation
- **GIVEN** a conversation with a completed reply is saved
- **WHEN** the chat opens after a restart
- **THEN** that reply shows Copy and Insert

### Requirement: Copy puts the reply on the clipboard
Clicking Copy SHALL put the reply's text, as Markdown source, on the system clipboard.

#### Scenario: Copy a reply with formatting
- **GIVEN** a completed reply contains a heading and a bulleted list
- **WHEN** the user clicks Copy
- **THEN** the clipboard holds the reply's Markdown source, including the heading and list markup

### Requirement: Insert puts the reply into an open note
Clicking Insert SHALL insert the reply's Markdown source into an open note at that note's cursor, on lines of its own. When no note is open, it SHALL insert nothing and show a notice reporting that no note is open.

#### Scenario: Insert into the open note
- **GIVEN** exactly one note is open and its cursor is at the end of a paragraph
- **WHEN** the user clicks Insert on a completed reply
- **THEN** the reply's Markdown source is inserted at the cursor, starting on a new line and followed by a line break

#### Scenario: No note open
- **GIVEN** no note is open
- **WHEN** the user clicks Insert
- **THEN** nothing is inserted and a notice reports that no note is open
