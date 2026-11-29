# Spec Delta

## ADDED Requirements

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
