# chat-session Specification

## Purpose

Creates and runs Copilot sessions for conversations: sending prompts, streaming replies, cancelling turns, choosing the model and showing agent activity.

## Requirements

### Requirement: Sessions run in a plugin-owned working directory
The Copilot CLI process and every session the plugin creates SHALL use a dedicated working directory owned by the plugin, outside the vault, and never Obsidian's own process working directory. The location per OS is fixed by ADR 0009.

#### Scenario: Default location on macOS
- **WHEN** the plugin starts the Copilot CLI on macOS
- **THEN** the CLI and its sessions use `~/Library/Application Support/copilot-agents/workspace` as working directory

#### Scenario: Default location on Windows
- **WHEN** the plugin starts the Copilot CLI on Windows
- **THEN** the CLI and its sessions use `%LOCALAPPDATA%\copilot-agents\workspace` as working directory

#### Scenario: Default location on Linux
- **WHEN** the plugin starts the Copilot CLI on Linux
- **THEN** the CLI and its sessions use `$XDG_STATE_HOME/copilot-agents/workspace`, or `~/.local/state/copilot-agents/workspace` when `XDG_STATE_HOME` is not set

### Requirement: The working directory is created before the CLI starts
The plugin SHALL create the working directory if it does not exist before it starts the Copilot CLI. If the directory cannot be created, the plugin SHALL NOT start the CLI and SHALL show a notice that names the directory and the reason.

#### Scenario: First start
- **WHEN** the plugin starts and the working directory does not exist
- **THEN** the directory is created and the CLI starts in it

#### Scenario: Directory cannot be created
- **WHEN** the working directory cannot be created, for example because a parent folder is not writable
- **THEN** the CLI is not started
- **AND** a notice names the directory and the error

### Requirement: A chat turn has no fixed time limit
A chat turn SHALL run until the reply completes, the user cancels, the CLI reports an error, or the inactivity limit is reached. There SHALL be no limit on the total duration of a turn.

#### Scenario: Reply that takes longer than a minute
- **WHEN** the CLI keeps streaming a reply for more than 60 seconds
- **THEN** the reply streams to the end and is shown as complete, without an error

### Requirement: A chat turn ends after 5 minutes without activity
When the CLI has sent no event for a running turn for 5 minutes, the plugin SHALL stop the turn on the CLI and show an error in the message saying that Copilot did not respond for 5 minutes.

#### Scenario: CLI stops responding
- **GIVEN** a chat turn is running
- **WHEN** no event arrives from the CLI for 5 minutes
- **THEN** the turn is stopped on the CLI
- **AND** the message keeps the text received so far and shows the inactivity error

#### Scenario: Slow but active reply
- **WHEN** the CLI sends at least one event every few minutes, for a total of more than 5 minutes
- **THEN** the turn is not stopped

### Requirement: Cancel stops the chat turn on the CLI
When the user cancels a running chat turn, with the Stop button or with Escape in the chat input, the plugin SHALL stop the turn on the CLI, keep the text received so far, mark the message as cancelled, and add no further text to it.

#### Scenario: Cancel with the Stop button
- **GIVEN** a reply is streaming
- **WHEN** the user clicks Stop
- **THEN** the CLI is told to stop the turn
- **AND** the message keeps the text received so far, is marked as cancelled, and does not grow afterwards

#### Scenario: Cancel with Escape
- **GIVEN** a reply is streaming
- **WHEN** the user presses Escape in the chat input
- **THEN** the CLI is told to stop the turn
- **AND** the message keeps the text received so far, is marked as cancelled, and does not grow afterwards

### Requirement: The chat shows a Stop button while a turn runs
While a chat turn runs, the button next to the chat input SHALL read Stop instead of Send and cancel the turn when clicked. After a cancel it SHALL stay disabled until the turn has ended, and then read Send again.

#### Scenario: Stop replaces Send during a turn
- **WHEN** the user sends a message
- **THEN** the button reads Stop and can be clicked until the turn ends

#### Scenario: Stop while the cancel is being confirmed
- **GIVEN** the user clicked Stop or pressed Escape
- **WHEN** the CLI has not yet confirmed the cancel
- **THEN** the button is disabled

#### Scenario: Send is back after the turn
- **WHEN** a turn completes, fails or is cancelled
- **THEN** the button reads Send and is enabled

### Requirement: Chat turns do not overlap
The plugin SHALL NOT start a new turn in a conversation until the previous turn has ended, including a cancelled turn that the CLI has not yet confirmed. Output of a turn SHALL appear only in that turn's message.

#### Scenario: Send right after cancel
- **GIVEN** the user cancelled a turn and the CLI has not yet confirmed
- **WHEN** the user tries to send another message
- **THEN** sending is not possible until the cancelled turn has ended

#### Scenario: No output from an earlier turn
- **WHEN** the user sends a message after an earlier turn was cancelled
- **THEN** the new message shows only output of the new turn

### Requirement: A cancel the CLI does not confirm drops the session
When the CLI does not confirm a cancel within 10 seconds, the plugin SHALL end the turn, drop that conversation's session, and start a new session for the next message in that conversation.

#### Scenario: Cancel not confirmed
- **GIVEN** the user cancelled a turn
- **WHEN** the CLI has not confirmed after 10 seconds
- **THEN** the turn ends, the message is marked as cancelled, and sending is possible again
- **AND** the next message in that conversation runs in a new session

### Requirement: A failed chat turn shows the error and stays final
When the CLI reports an error for a running turn, the plugin SHALL keep the text received so far, show the error in the message, and ignore any later output for that turn.

#### Scenario: Error mid-reply
- **GIVEN** part of a reply has streamed
- **WHEN** the CLI reports an error for the turn
- **THEN** the message shows the partial text and the error
- **AND** the message does not change afterwards

### Requirement: The chat opens from the ribbon and commands
The plugin SHALL offer a ribbon icon and an "Open chat" command that open the chat view in the right sidebar, or focus it when it is already open, and a "Toggle chat" command that closes every open chat view, or opens one when none is open.

#### Scenario: Open the chat for the first time
- **GIVEN** no chat view is open
- **WHEN** the user clicks the chat ribbon icon or runs "Open chat"
- **THEN** a chat view opens in the right sidebar and gets focus

#### Scenario: Open an already open chat
- **GIVEN** a chat view is open
- **WHEN** the user runs "Open chat"
- **THEN** the existing chat view gets focus and no second view opens

#### Scenario: Toggle the chat
- **GIVEN** a chat view is open
- **WHEN** the user runs "Toggle chat"
- **THEN** every chat view closes, and running "Toggle chat" again opens one

### Requirement: The user sends a message from the chat input
Pressing Enter in the chat input, or clicking Send, SHALL send the input's text with surrounding whitespace removed, clear the input, and show the user's message followed by a reply placeholder. Shift+Enter SHALL add a new line instead. An input that is empty or only whitespace SHALL send nothing.

#### Scenario: Send with Enter
- **WHEN** the user types "Summarize this note" and presses Enter
- **THEN** the input is cleared, the message "Summarize this note" appears in the conversation, and a reply placeholder appears below it

#### Scenario: New line with Shift+Enter
- **WHEN** the user presses Shift+Enter in the chat input
- **THEN** a new line is added to the input and nothing is sent

#### Scenario: Empty input
- **WHEN** the input holds only spaces and the user presses Enter
- **THEN** nothing is sent and no message appears

### Requirement: The reply streams into the chat
While a reply streams, the chat SHALL show the text received so far as plain text and grow it as more arrives. When the reply completes, the chat SHALL show it rendered as Markdown. A reply that completes without streamed text SHALL show the CLI's final message.

#### Scenario: Streaming reply
- **WHEN** the CLI streams a reply in several chunks
- **THEN** the reply message shows the text received so far after each chunk
- **AND** once the reply completes it is shown rendered as Markdown

#### Scenario: Reply without streamed chunks
- **WHEN** the CLI completes a turn with a final message but sent no streamed text
- **THEN** the reply message shows that final message

### Requirement: Each conversation has its own session
The plugin SHALL create one Copilot session per conversation when the conversation's first message is sent, with the conversation's model, and SHALL reuse it for later messages in that conversation while it stays open. Different conversations SHALL NOT share a session.

#### Scenario: Follow-up question
- **GIVEN** the user sent a message in a conversation and the reply completed
- **WHEN** the user sends a follow-up message in the same conversation
- **THEN** it runs in the same session, so the model knows the earlier turn

#### Scenario: New conversation
- **GIVEN** a conversation has a session
- **WHEN** the user starts a new conversation and sends a message
- **THEN** that message runs in a new session

### Requirement: Chat sessions are told to suggest content, not change files
Every chat session SHALL get a system message saying that it is an assistant inside Obsidian, that it provides suggestions, explanations and content the user can use, and that it never creates, modifies or saves files itself but provides modified content for the user to review and apply.

#### Scenario: Ask for an edit
- **WHEN** a chat session is created
- **THEN** its system message tells the model to provide the changed content for the user to apply instead of changing files

### Requirement: The user picks the model per conversation
The chat SHALL show a model picker below the input that lists the connection's model catalog and shows the current conversation's model. Choosing a model SHALL store it with the conversation and close its session, so the next message runs in a new session with that model. The picker SHALL be disabled while a turn runs.

#### Scenario: Change the model
- **GIVEN** a conversation uses model Auto and has a session
- **WHEN** the user picks GPT in the model picker
- **THEN** the conversation's saved model is GPT
- **AND** the next message runs in a new session created with GPT

#### Scenario: Picker during a turn
- **WHEN** a reply is streaming
- **THEN** the model picker cannot be changed until the turn has ended

#### Scenario: Catalog arrives after the chat opened
- **GIVEN** the chat view is open and the model catalog was empty
- **WHEN** the catalog loads
- **THEN** the picker lists the models and shows the conversation's model

### Requirement: A conversation whose model is not offered falls back to the first model
When the catalog does not contain the current conversation's model, the picker SHALL select the first model in the catalog, store it as the conversation's model, and close the conversation's session. When the catalog does contain it, the conversation and its session SHALL stay as they are.

#### Scenario: Model no longer offered
- **GIVEN** the current conversation uses a model that the refreshed catalog does not contain
- **WHEN** the catalog loads
- **THEN** the conversation's model becomes the first model in the catalog and is saved
- **AND** the next message runs in a new session

#### Scenario: Model still offered
- **GIVEN** the current conversation uses model Auto and has a session
- **WHEN** a refreshed catalog that contains Auto loads
- **THEN** the conversation keeps Auto and its session

### Requirement: A new conversation starts with the chat default model
A new conversation SHALL use the chat default model (today `defaultChatModel`: a model id, default `auto`, stored with the chat data).

#### Scenario: Fresh install
- **GIVEN** no chat data has been saved, and the model catalog is empty or contains `auto`
- **WHEN** the chat view opens and creates its first conversation
- **THEN** the conversation's model is `auto`

### Requirement: Without a connection the chat sends nothing
When no Copilot connection exists, sending SHALL show a notice reporting that Copilot is not connected, add no message to the conversation, and leave the typed text in the input.

#### Scenario: CLI not found at start
- **GIVEN** no Copilot CLI was found when the plugin started
- **WHEN** the user types a message and presses Enter
- **THEN** a notice reports that Copilot is not connected
- **AND** no message is added and the text stays in the input

### Requirement: A session that cannot be created fails the turn and is retried
When the session for a conversation cannot be created, the turn SHALL fail: the reply message SHALL show an error and a notice SHALL show it. The next message in that conversation SHALL try to create a session again.

#### Scenario: Session creation fails
- **GIVEN** a connection exists but the CLI rejects creating a session
- **WHEN** the user sends a message
- **THEN** the user's message stays in the conversation and the reply shows an error
- **AND** sending is possible again, and the next message tries to create a new session

### Requirement: Closing the chat view ends its sessions
When a chat view closes, including when the plugin unloads, the plugin SHALL close every session of that view and cancel a turn that is still running.

#### Scenario: Close the chat while a reply streams
- **GIVEN** a reply is streaming in a chat view
- **WHEN** the user closes that chat view
- **THEN** the view's sessions are closed and the running turn is cancelled
