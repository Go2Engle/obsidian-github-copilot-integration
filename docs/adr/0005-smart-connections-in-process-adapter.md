# 0005. Integrate Smart Connections in-process through one adapter

- Status: Accepted
- Date: 2026-11-28
- Capabilities: semantic-context, vault-context, tool-permissions

## Context

Agents should use the semantic index the Smart Connections plugin already keeps for the vault. Options: call its Smart Environment in the same Obsidian process, run an external MCP server that reads `.smart-env/` files (e.g. smart-connections-mcp), or read those files ourselves. Smart Connections has no documented public API and changes often (Core v4 requires Smart Environment v3).

## Decision

Call Smart Connections in-process from SDK tools, through a single adapter that detects the plugin, checks readiness and version, and exposes read-only operations (semantic search, related notes, block retrieval). Nothing outside the adapter touches Smart Connections internals.

## Alternatives considered

- External MCP server — works without code, but reads an on-disk format that changes, loads a second embedding model, and was tested against older data.
- Reading `.smart-env/` directly — all downsides of the MCP route, no benefits.

## Consequences

- Always-fresh index, no extra process or model, fast lookups.
- Smart Connections updates can break the adapter: supported versions are pinned and checked, and the plugin degrades gracefully when Smart Connections is absent or incompatible.
- The external MCP server remains usable as a stopgap via `mcp-servers`.
