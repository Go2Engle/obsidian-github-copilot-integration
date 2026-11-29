# Spec Delta

## ADDED Requirements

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
