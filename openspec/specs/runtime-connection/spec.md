# runtime-connection Specification

## Purpose

Finds and starts the user's Copilot CLI as a separate process, keeps the connection and its model catalog, reconnects and stops it, so that chat and editor actions have a running Copilot runtime.

## Requirements

### Requirement: The plugin finds the Copilot CLI
When the CLI path override is off, the plugin SHALL search the operating system's well-known install locations for the Copilot CLI, then the `PATH`, and use the first file that exists. On Windows the `PATH` search SHALL include the user and machine `PATH` stored in the registry, which Obsidian's own process may not see.

#### Scenario: npm global install on Windows
- **GIVEN** the override is off and the CLI was installed with `npm install -g` into `%APPDATA%\npm`
- **WHEN** the plugin starts on Windows
- **THEN** the CLI in that folder is used

#### Scenario: Homebrew install on macOS
- **GIVEN** the override is off and the CLI was installed with Homebrew into `/opt/homebrew/bin`
- **WHEN** the plugin starts on macOS
- **THEN** the CLI in that folder is used

#### Scenario: CLI on the PATH on Linux
- **GIVEN** the override is off, the CLI is in none of the well-known locations, and `copilot` is on the `PATH` Obsidian was started with
- **WHEN** the plugin starts on Linux
- **THEN** the CLI found on that `PATH` is used

### Requirement: The CLI path override replaces discovery
The plugin SHALL offer two settings: `cliPathOverride` ("Use custom CLI path"; on or off; default off) and `cliPath` ("Path to Copilot executable"; a file path; default empty). When the override is on and the path is not empty after trimming, the plugin SHALL start that file without searching. When the override is on but the path is empty, the plugin SHALL search as if it were off.

#### Scenario: Override with a path
- **GIVEN** `cliPathOverride` is on and `cliPath` holds the path of an existing CLI file with leading and trailing spaces
- **WHEN** the connection starts
- **THEN** the plugin starts the file at the trimmed path and does not search the well-known locations

#### Scenario: Override with an empty path
- **GIVEN** `cliPathOverride` is on and `cliPath` is empty
- **WHEN** the connection starts
- **THEN** the plugin searches for the CLI as when the override is off

#### Scenario: Path field only while the override is on
- **WHEN** the user turns `cliPathOverride` off in the settings tab
- **THEN** the path field is hidden, and it is shown again when the override is turned on

#### Scenario: Choose the file with Browse
- **WHEN** the user picks a file with the Browse button next to the path field
- **THEN** its full path is put into `cliPath` and saved

### Requirement: A missing CLI is reported and nothing starts
When no CLI is found, the plugin SHALL show a notice reporting that the Copilot CLI was not found and how to install it, and SHALL NOT start a connection. The plugin itself SHALL still load.

#### Scenario: No CLI installed
- **GIVEN** the override is off and no CLI exists in any searched location
- **WHEN** the plugin starts
- **THEN** a notice reports that the Copilot CLI was not found and how to install it
- **AND** no CLI process is started, and the plugin's commands and settings tab are available

### Requirement: A failed CLI start is reported and the plugin still loads
When the CLI is found but the connection cannot be started, the plugin SHALL show a notice reporting that Copilot could not be started, with the error, SHALL NOT load the model catalog, and SHALL still finish loading.

#### Scenario: CLI exits during start
- **GIVEN** a CLI path is found or configured
- **WHEN** starting the connection fails with an error
- **THEN** a notice reports that Copilot could not be started, with the error
- **AND** no models are offered, and the plugin's commands and settings tab are available

### Requirement: The CLI runs as a separate process with the per-OS transport
The plugin SHALL run the Copilot CLI at the found or configured path as a separate process that it starts itself, and SHALL NOT use a runtime bundled with or downloaded by the SDK. It SHALL connect over TCP on Windows and over stdio on macOS and Linux.

#### Scenario: Windows
- **WHEN** the plugin starts the CLI on Windows
- **THEN** the CLI runs as a child process at the chosen path and the plugin connects to it over TCP

#### Scenario: macOS and Linux
- **WHEN** the plugin starts the CLI on macOS or Linux
- **THEN** the CLI runs as a child process at the chosen path and the plugin connects to it over its standard input and output

### Requirement: Windows command shims can be used as the CLI
On Windows, a CLI path ending in `.cmd` or `.bat` SHALL be started through the Windows command interpreter, so npm-installed CLI wrappers work.

#### Scenario: npm wrapper as CLI
- **GIVEN** the CLI path on Windows is `C:\Users\me\AppData\Roaming\npm\copilot.cmd`
- **WHEN** the plugin starts the CLI
- **THEN** the CLI starts through `cmd.exe` and the connection is made

### Requirement: The plugin uses the Copilot CLI's own login and configuration
The plugin SHALL authenticate as the user signed in to the Copilot CLI and SHALL NOT ask for or store GitHub credentials. Sessions SHALL get the user's Copilot CLI configuration, such as MCP servers added with `copilot mcp add`.

#### Scenario: Signed in through the terminal
- **GIVEN** the user ran `copilot login` in a terminal
- **WHEN** the plugin starts and the user sends a chat message
- **THEN** the reply comes from the signed-in user's Copilot account, and no token is stored in the plugin's data

#### Scenario: User-level MCP server
- **GIVEN** the user added an MCP server to the Copilot CLI with `copilot mcp add`
- **WHEN** a plugin session starts
- **THEN** the CLI also starts that MCP server for the plugin's session

### Requirement: The connection loads a model catalog
After the connection starts, the plugin SHALL load the list of models the user can use, leaving out models disabled by policy, and offer it to the model choices in chat and settings.

#### Scenario: Catalog loaded at start
- **GIVEN** the CLI offers the models Auto and GPT, and a third model disabled by policy
- **WHEN** the connection has started
- **THEN** the model choices list Auto and GPT only

#### Scenario: Catalog fails to load at start
- **WHEN** the connection starts but loading the models fails
- **THEN** the connection stays up, and a notice reports that the models could not be loaded, with the error, and that they can be retried in the plugin settings

#### Scenario: Empty catalog
- **WHEN** the CLI returns no usable models
- **THEN** loading the catalog counts as failed and models listed before stay as they were

### Requirement: The model catalog can be retried from the settings tab
The settings tab SHALL offer a Retry action that loads the model catalog again from the current connection. When the tab opens with an empty catalog and a connection exists, it SHALL load the catalog in the background and redraw once the models arrive.

#### Scenario: Retry after a network failure
- **GIVEN** the catalog failed to load at start
- **WHEN** the user clicks Retry in the settings tab and loading succeeds
- **THEN** the settings tab and every open chat view list the models

#### Scenario: Retry fails
- **WHEN** the user clicks Retry and loading fails
- **THEN** a notice reports that the models could not be loaded, with the error

#### Scenario: Open the tab without models
- **GIVEN** a connection exists and the catalog is empty
- **WHEN** the user opens the settings tab
- **THEN** the catalog loads in the background and the tab redraws with the models

### Requirement: A catalog only applies to the connection it came from
A model list that arrives after the connection was replaced SHALL be discarded, and the models of the current connection SHALL stay.

#### Scenario: Reconnect while models load
- **GIVEN** loading the catalog is in progress
- **WHEN** the connection is replaced before the list arrives
- **THEN** the late list is not shown and the loading reports that the connection changed

### Requirement: Reconnect restarts the connection with the current settings
When the user triggers Reconnect, the plugin SHALL cancel running chat turns and close all chat sessions, then stop the old CLI, clear the model catalog, and start the connection again with the current settings, including loading the catalog.

#### Scenario: Reconnect with a new path
- **GIVEN** the CLI path override is on and the user changed `cliPath`
- **WHEN** the user triggers Reconnect
- **THEN** the old CLI is stopped and the CLI at the new path is started

#### Scenario: Chat sessions close before the old CLI stops
- **GIVEN** the CLI path override is on and a chat conversation has an open session
- **WHEN** the user triggers Reconnect
- **THEN** the chat session is closed before the old CLI is stopped
- **AND** the next message in that conversation runs in a new session on the new connection

### Requirement: The CLI is stopped when the plugin unloads
When the plugin is disabled or Obsidian closes, the plugin SHALL stop the CLI process it started.

#### Scenario: Disable the plugin
- **GIVEN** the plugin is connected to a CLI it started
- **WHEN** the user disables the plugin
- **THEN** the plugin tells the CLI to stop and the CLI process ends
