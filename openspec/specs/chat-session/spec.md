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
