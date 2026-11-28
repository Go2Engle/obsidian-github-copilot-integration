# 0002. Reach Copilot only through the SDK and the Copilot CLI

- Status: Accepted
- Date: 2026-11-28
- Capabilities: runtime-connection, chat-session, custom-agents, mcp-servers, tool-permissions, editor-actions

## Context

The plugin needs Copilot chat, custom agents, MCP servers and tool approval. The Copilot SDK is a thin JSON-RPC client for the Copilot CLI; the CLI runs the agent loop, model calls, MCP servers, sub-agents and session state. Older Obsidian plugins call Copilot's chat endpoints directly with a token, which is undocumented and can break or violate terms at any time. Obsidian's Electron cannot run as Node, so the CLI has to run as a separate process.

## Decision

The plugin talks to Copilot only through `@microsoft/copilot-sdk` (v2) and a separately running Copilot CLI process. No undocumented Copilot endpoints and no other model providers.

## Alternatives considered

- Calling Copilot's chat API directly — undocumented, and the agent loop, MCP client and tool calling would have to be rebuilt.
- Bring-your-own-key with another agent framework — no Copilot subscription, out of scope.

## Consequences

- Custom agents, MCP and sub-agents come from the CLI; the plugin is the UI and configuration layer.
- The plugin depends on the SDK and CLI versions: both are pinned, and `build.js` patches the bundled SDK, so every upgrade is its own change.
- How the CLI is provided (shipped with the plugin or found on PATH) is a separate decision.
