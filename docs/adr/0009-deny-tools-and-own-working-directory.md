# 0009. Deny all tool requests until approval exists, and run sessions in a plugin-owned directory

- Status: Proposed
- Date: 2026-11-28
- Capabilities: tool-permissions, chat-session, editor-actions, runtime-connection, vault-tools, custom-agents, mcp-servers

## Context

The plugin creates its client in `coding-agent` mode (AGENTS.md), so sessions have the Copilot CLI's built-in tools (shell, file read and write, and more). Until now every session approved every permission request (`approveAll`), and no working directory was set, so the CLI used Obsidian's process working directory (often `/` on macOS). The approval dialog belongs to `tool-permissions`, which is planned for M2. Until then the plugin needs a safe rule, and later capabilities need to know what they build on. See review finding F1.

## Decision

- **Deny by default:** every permission request from any plugin session is answered with a rejection (`{ kind: "reject" }`) and feedback that tools are not available in this plugin. There is one permission handler for all sessions; `tool-permissions` later replaces it with the approval dialog, and nothing else calls `approveAll`.
- **Own working directory:** the CLI process and every session use a plugin-owned directory outside the vault that the plugin creates and never fills:
  - macOS: `~/Library/Application Support/copilot-agents/workspace`
  - Windows: `%LOCALAPPDATA%\copilot-agents\workspace`
  - Linux: `$XDG_STATE_HOME/copilot-agents/workspace` (default `~/.local/state/copilot-agents/workspace`)
  The folder name is the plugin `id` from `manifest.json`. If the directory cannot be created, the CLI is not started.
- The client stays in `coding-agent` mode; tools stay visible to the model and are stopped at the permission step.

## Alternatives considered

- Keep `approveAll` and rely on the system prompt — no protection against prompt injection from note content.
- Hide all built-in tools (`excludedTools: ["builtin:*"]`) — also strong, but tool names and filters change between CLI versions, and `tool-permissions` needs the tools visible again; the permission handler is the single point where the approval dialog plugs in. Can be added as an extra layer later.
- Switch the client to `empty` mode — conflicts with the AGENTS.md rule to use `coding-agent` and changes far more than tool access.
- Use the vault as working directory — the agent could read notes through tools that do not ask for permission; vault access belongs to `vault-tools` with scoped, approved tools.
- Use the OS temp directory — it can be cleaned while a session runs, and temp paths differ per user session.

## Consequences

- No tool runs until `tool-permissions` ships; replies that need tools come back without them.
- Tools that run without a permission request only see an empty directory.
- `tool-permissions` supersedes the deny-by-default part of this ADR when the approval dialog lands; `vault-tools` must give vault access through its own scoped tools, not through the working directory.
- The working directory sits next to the log folder from ADR 0008 on Windows and Linux; macOS uses Application Support because `~/Library/Logs` is for logs only.
