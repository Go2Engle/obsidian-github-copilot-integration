# 0006. Use the user-installed Copilot CLI

- Status: Accepted
- Date: 2026-11-28
- Capabilities: runtime-connection, plugin-settings, diagnostics-logging

## Context

The SDK needs a Copilot CLI runtime (ADR 0002). Options are the CLI the user installs (winget, Homebrew, npm), a runtime the plugin ships, or a runtime the plugin downloads. The SDK's per-platform runtime packages (`@microsoft/copilot-sdk-<platform>`) are MIT-licensed but about 200 MB each, and an Obsidian community release can only ship `main.js`, `manifest.json` and `styles.css`. The v2 SDK needs a CLI that speaks protocol 4 (CLI ≥ 1.0.117).

## Decision

The plugin uses the Copilot CLI the user installed. It keeps the existing per-OS discovery and the existing CLI path override setting, and checks the CLI version and protocol at startup. When the CLI is missing or incompatible, the plugin shows a clear message naming the required version and how to install or update it, and does not start sessions.

## Alternatives considered

- Ship the runtime with the plugin — impossible through the community store, and about 200 MB per OS.
- Download the pinned runtime on first start — exact version match, but a large download and an update mechanism the plugin would own. Can be added later as an opt-in, superseding this ADR.

## Consequences

- Small plugin, no download or update logic, the user controls the CLI.
- CLI updates can break compatibility; the startup check must catch it and say what to do.
- The `runtime-connection` spec covers discovery, the override setting and the version check; the override setting lives in the `plugin-settings` section for runtime-connection.
