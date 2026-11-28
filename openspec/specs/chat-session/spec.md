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
