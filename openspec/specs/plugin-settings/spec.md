# plugin-settings Specification

## Purpose

Stores the plugin's settings and other persisted data, applies defaults and validation, and keeps saved data intact across saves, restarts and upgrades.

## Requirements

### Requirement: Saving plugin options keeps saved conversations
When the user changes an option in the settings tab, the plugin SHALL save it without removing or changing the saved conversations.

#### Scenario: Change an option with conversations saved
- **GIVEN** at least one conversation is saved
- **WHEN** the user changes any option in the settings tab
- **THEN** the saved data still contains every conversation unchanged
- **AND** after restarting Obsidian the conversations are still there

#### Scenario: Change an option while the chat view is closed
- **GIVEN** conversations are saved and no chat view is open
- **WHEN** the user changes an option and then restarts Obsidian
- **THEN** the conversations are still there when the chat view is opened

### Requirement: Saving conversations keeps plugin options
When the chat view saves conversations, the plugin SHALL keep all plugin options as they were last saved.

#### Scenario: Send a message after changing an option
- **GIVEN** the user changed an option in the settings tab
- **WHEN** a chat reply completes and the conversation is saved
- **THEN** the saved data contains the changed option

### Requirement: Overlapping saves are all kept
When a save starts while another save is still running, the plugin SHALL apply both, in the order they were started, so neither change is lost.

#### Scenario: Option change and conversation save at the same time
- **WHEN** a conversation save and a plugin option save are started before either has finished
- **THEN** the saved data contains both the new option value and the new conversation state

### Requirement: Plugin options start from their defaults
When the saved data is missing, empty or not an object, the plugin SHALL use the default of every plugin option, as each owning capability defines it.

#### Scenario: First start
- **GIVEN** the plugin has never saved data in this vault
- **WHEN** the plugin loads
- **THEN** every plugin option has its default value, for example `cliPathOverride` is off and `cliPath` is empty

#### Scenario: Unreadable data
- **GIVEN** the saved data is not an object, for example a plain string
- **WHEN** the plugin loads
- **THEN** every plugin option has its default value and the plugin loads normally

### Requirement: An invalid saved option falls back on its own
When the plugin loads, a saved plugin option whose value has the wrong type SHALL be replaced by its default, while every other option keeps its saved value. In a saved list option, each malformed entry SHALL be dropped and the valid entries kept.

#### Scenario: Wrong type for one option
- **GIVEN** the saved data has `cliPathOverride` set to the text `"yes"` and `cliPath` set to a valid file path
- **WHEN** the plugin loads
- **THEN** `cliPathOverride` is off and `cliPath` keeps the saved path

#### Scenario: One malformed entry in a list
- **GIVEN** a saved list option contains one entry that lacks a required field and two valid entries
- **WHEN** the plugin loads
- **THEN** the two valid entries are loaded and the malformed entry is not

### Requirement: Option changes are saved as they are made
Each change to a plugin option in the settings tab SHALL be saved right away, without a separate save step, and SHALL still be set after Obsidian restarts.

#### Scenario: Toggle an option and restart
- **WHEN** the user turns on "Use custom CLI path" in the settings tab and then restarts Obsidian
- **THEN** the option is still on, without the user having pressed any save button

#### Scenario: Type into a text option
- **WHEN** the user types a path into "Path to Copilot executable"
- **THEN** the saved data holds the typed path after each change
