# 0008. Log outside the vault, rotate by size, CLI follows the plugin level

- Status: Accepted
- Date: 2026-11-28
- Capabilities: diagnostics-logging, plugin-settings, runtime-connection

## Context

The plugin writes diagnostic logs to a file with a configurable path and level (default info). A default inside the vault gets synced by Obsidian Sync or iCloud and clutters the vault; an unbounded file grows forever. The Copilot CLI has its own log level, settable through the SDK's `observability.logLevel` (`none`, `error`, `warning`, `info`, `debug`, `all`).

## Decision

- **Default path:** outside the vault, in the OS log folder, one file per vault. The folder is named after the plugin `id` in `manifest.json` (`copilot-agents`):
  - macOS: `~/Library/Logs/copilot-agents/<vault-name>.log`
  - Windows: `%LOCALAPPDATA%\copilot-agents\logs\<vault-name>.log`
  - Linux: `$XDG_STATE_HOME/copilot-agents/logs/<vault-name>.log` (default `~/.local/state/copilot-agents/logs/<vault-name>.log`)
  The vault name is sanitised for the file system. The user can override the path in settings.
- **Rotation:** rotate when the file reaches 5 MB and keep 3 old files (`.1` to `.3`).
- **CLI level:** the plugin passes its level to the CLI via `observability.logLevel` (error → error, warn → warning, info → info, debug → debug).

## Alternatives considered

- Plugin folder inside the vault — easy to find, but synced and per-device noise.
- Daily files or no rotation — harder to bound disk use.
- Independent CLI level — one more setting with little benefit.

## Consequences

- Bounded disk use (about 20 MB per vault) and no sync churn.
- The settings tab should offer "open log folder" so users can find the file.
- A level change must reach the CLI: if the SDK cannot change it on a running client, the client restarts or the change applies at the next start; the `diagnostics-logging` spec states which.
