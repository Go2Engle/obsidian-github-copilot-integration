# editor-actions Specification

## Purpose

Lets the user run Copilot on the current note from the editor: inline edit (append or replace), the action palette, and built-in and custom actions, each in its own short-lived session.

## Requirements

### Requirement: An editor action has no fixed time limit
An action or inline edit SHALL run until the reply completes, the user cancels, the CLI reports an error, or the CLI has sent no event for 5 minutes. There SHALL be no limit on the total duration.

#### Scenario: Long reply
- **WHEN** an action's reply streams for more than 60 seconds
- **THEN** the full reply is inserted, or offered as a diff in replace mode, when it completes

#### Scenario: CLI stops responding
- **WHEN** no event arrives from the CLI for 5 minutes while an action runs
- **THEN** the turn is stopped on the CLI and a notice says that Copilot did not respond

### Requirement: Cancel stops the editor action on the CLI
When the user cancels a running action or inline edit, the plugin SHALL stop the turn on the CLI and remove the progress indicator from the note.

#### Scenario: Cancel with Escape
- **GIVEN** an action is streaming into the progress indicator
- **WHEN** the user presses Escape
- **THEN** the CLI is told to stop the turn and the progress indicator disappears

### Requirement: A failed or cancelled editor action changes nothing
When an action or inline edit fails, reaches the inactivity limit, or is cancelled, the plugin SHALL NOT insert any text into the note and SHALL NOT offer a diff. A failure or inactivity SHALL show a notice with the reason.

#### Scenario: Error after partial output
- **GIVEN** part of an action's reply has streamed
- **WHEN** the CLI reports an error
- **THEN** the note is unchanged, no diff is shown, and a notice shows the error

#### Scenario: Cancelled replace action
- **GIVEN** a replace-mode action is streaming
- **WHEN** the user cancels it
- **THEN** the selection is unchanged and no diff is shown
