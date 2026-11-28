# 0010. Use the user's Copilot CLI configuration, no isolation

- Status: Accepted
- Date: 2026-11-29
- Capabilities: mcp-servers, custom-agents, runtime-connection, chat-session, tool-permissions

## Context

The plugin starts the user's installed Copilot CLI (ADR 0006) with the user's login (ADR 0007). That CLI also reads the user's own configuration in `~/.copilot/` (or `$COPILOT_HOME`): user-level MCP servers in `mcp-config.json`, and probably custom agents, instructions and skills as well. A test run showed the effect: an MCP server added with `copilot mcp add` was started for the plugin's chat sessions too, failed to start in the plugin's restricted environment (review F10), and blocked the turn until it timed out.

Isolating the plugin (for example a plugin-owned `COPILOT_HOME`) would also move the login and every other CLI setting, and users would have to configure MCP servers twice.

## Decision

The plugin does not isolate itself from the user's Copilot CLI configuration. Sessions get whatever MCP servers, agents and instructions the user configured for the CLI, plus what the plugin adds itself.

Because of this, the `mcp-servers` capability must handle MCP servers the plugin did not configure and that may fail:

- detect when an MCP server fails to start, times out or crashes, whichever source it comes from;
- show the user which server failed and why, without blocking or silently stalling the chat turn;
- let the user continue without the failed server.

## Alternatives considered

- Isolate with a plugin-owned `COPILOT_HOME` — predictable, but moves the login (conflicts with ADR 0007) and duplicates configuration.
- Disable user-level MCP servers for plugin sessions only — keeps the login, but users lose servers they expect to work; can be revisited as an opt-in setting.

## Consequences

- One configuration for the CLI and the plugin; MCP servers added in the terminal also work in Obsidian.
- The plugin's behaviour depends on the user's CLI setup. Failures of user-configured MCP servers are expected and must be surfaced by `mcp-servers`, and the turn-inactivity handling in `chat-session` must not be the only thing that ends a stalled start.
- MCP servers started via `npx`/`uvx` need a normal user environment (`HOME`, a `PATH` that finds Node or Python); the CLI environment policy for review F10 in `runtime-connection` must account for this.
- Integration tests must not depend on the developer's CLI configuration; they either run with an empty user MCP config or report it as a precondition.
- Which other parts of `~/.copilot/` (agents, instructions, skills) reach plugin sessions is to be verified when `custom-agents` is specified.
