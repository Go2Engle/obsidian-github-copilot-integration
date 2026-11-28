# tool-permissions Specification

## Purpose

Decides whether a tool call that a Copilot agent requests may run, so that no tool acts on the user's machine or vault without the user's consent.

## Requirements

### Requirement: Tool requests are denied while no approval dialog exists
The plugin SHALL reject every tool permission request from every Copilot session it creates, including chat and editor-action sessions, until an approval dialog is available. No requested tool SHALL run.

#### Scenario: Chat reply that would run a shell command
- **WHEN** the user asks in chat for something that makes the agent request a shell command
- **THEN** the request is rejected and the command does not run
- **AND** the reply still completes without the command's result

#### Scenario: Editor action that would write a file
- **WHEN** an editor action or inline edit makes the agent request a file write
- **THEN** the request is rejected and no file is created or changed

#### Scenario: Instructions inside a note
- **WHEN** the active note contains text that tells the agent to run a tool and that note is sent as chat context
- **THEN** any tool request that follows is rejected

### Requirement: The model is told why a tool was denied
Each rejection SHALL carry feedback telling the model that tools are not available in this plugin, so the model can answer without them instead of retrying.

#### Scenario: Rejection feedback
- **WHEN** a tool permission request is rejected
- **THEN** the rejection includes feedback stating that tools are not available in this plugin
