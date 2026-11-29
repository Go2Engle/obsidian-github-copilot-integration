# conversation-history Specification

## Purpose

Saves chat conversations with the plugin data and restores them, so the user finds their conversation again after closing the chat or restarting Obsidian, and lets the user start a new conversation.

## Requirements

### Requirement: A conversation is saved when a reply ends
When a reply ends, whether it completed, failed or was cancelled, the plugin SHALL save the conversation with the plugin data: each message with its role, text and time, the conversation's model, and which conversation is current. The chat SHALL also save the conversations when the chat view closes.

#### Scenario: Completed reply survives a restart
- **GIVEN** the user sent a message and the reply completed
- **WHEN** the user restarts Obsidian and opens the chat
- **THEN** the conversation shows the user's message and the reply

#### Scenario: Failed reply is saved too
- **GIVEN** a reply failed with an error after part of it streamed
- **WHEN** the user restarts Obsidian and opens the chat
- **THEN** the conversation shows the user's message and the reply with the text received and the error

### Requirement: The chat reopens the current conversation
When the chat view opens and conversations are saved, it SHALL show the current conversation's messages in their order: the user's messages as plain text and completed replies rendered as Markdown.

#### Scenario: Reopen after a restart
- **GIVEN** a conversation with two exchanges is the current conversation
- **WHEN** Obsidian restarts and the user opens the chat
- **THEN** the chat shows the four messages in the order they were sent, with the replies rendered as Markdown

#### Scenario: Close and reopen the chat
- **GIVEN** the chat shows a conversation
- **WHEN** the user closes the chat view and opens it again
- **THEN** the same conversation is shown

### Requirement: The first chat starts a conversation
When the chat view opens and no conversation is saved, it SHALL create a new, empty conversation, make it current and save it.

#### Scenario: First open in a vault
- **GIVEN** no conversation has been saved in this vault
- **WHEN** the user opens the chat
- **THEN** the chat shows an empty conversation
- **AND** the saved data holds that conversation as the current one

### Requirement: The user starts a new conversation
The chat SHALL offer a "New conversation" button. Clicking it SHALL create an empty conversation, make it current, show it in place of the previous one, and save the conversations. The previous conversation SHALL stay in the saved data.

#### Scenario: Start a new conversation
- **GIVEN** the chat shows a conversation with messages
- **WHEN** the user clicks "New conversation"
- **THEN** the chat shows an empty conversation
- **AND** after a restart the chat shows the new conversation, and the saved data still holds the previous one
