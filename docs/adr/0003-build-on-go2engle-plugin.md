# 0003. Build on go2engle's GitHub Copilot Integration plugin

- Status: Accepted
- Date: 2026-11-28
- Capabilities: all inherited capabilities (plugin-settings, runtime-connection, chat-session, conversation-history, vault-context, editor-actions)

## Context

go2engle's "GitHub Copilot Integration" plugin already uses the Copilot SDK for streaming chat, saved history, inline edit and an action palette. It is MIT-licensed. Its author notes it was "vibe coded", so its structure may not suit extension.

## Decision

Fork the plugin (cstotzer/obsidian-github-copilot-integration) and build on it. Keep the MIT licence and go2engle's copyright notice; add our own copyright line for new work.

## Alternatives considered

- Start from scratch — redoes working SDK integration, chat and inline edit.
- Build on the obsidian-copilot-agent spike — less mature, no editor features.

## Consequences

- The six inherited capabilities get baseline specs that describe current behaviour before new features are added; refactoring happens behind those specs.
- The fork needs its own plugin `id` and `name` in `manifest.json` so it can live beside the community plugin.
