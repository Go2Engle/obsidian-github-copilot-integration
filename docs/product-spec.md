# Obsidian Copilot Agent Plugin — Product Spec

As of 2026-11-28 · Christoph Stotzer

> Source of truth during planning: the shared doc at https://claude.ai/artifact/3HqFvDvmiMVSeWAc2vk2q4. This file is a snapshot of it.

## Overview

An Obsidian desktop plugin that runs GitHub Copilot agents inside the vault: custom agents, MCP servers and a full set of chat controls, built only on the official GitHub Copilot SDK.

- **Starting point:** a fork of [go2engle's GitHub Copilot Integration](https://github.com/go2engle/obsidian-github-copilot-integration). It already uses `@github/copilot-sdk` for streaming chat, saved history, inline edit and an action palette.
- **What this project adds:** custom agents, MCP servers, chat controls (run, cancel, edit, regenerate), approval of tool calls, semantic context from the Smart Connections plugin, and safe writes into the vault.
- **Runtime model:** the SDK is a JSON-RPC client for the Copilot CLI, and the CLI runs the agent loop, the MCP servers and the sub-agents. The plugin is the UI and configuration layer on top.
- **How to use this doc:** each capability in the breakdown below becomes one OpenSpec spec (`openspec/specs/<capability>/`) and is built through one or more changes.

## Goals and non-goals

The plugin succeeds when you can work with your own Copilot agents and MCP tools on vault notes as easily as in VS Code Chat.

**Goals**

1. **Copilot-native.** Talk to Copilot only through the official SDK and CLI, using the user's existing Copilot subscription. No undocumented endpoints.
2. **Custom agents.** Agents are defined as files in the vault, selected per chat, and delegated to as sub-agents.
3. **MCP.** Local (stdio) and remote (HTTP/SSE) MCP servers are configured per vault and optionally per agent.
4. **Full chat controls.** Run, cancel, edit and resend, regenerate, copy and insert. Conversations persist and can be switched.
5. **Safe by default.** The user approves tool calls, sees a diff before vault writes, and can undo agent edits.
6. **Reuse the foundation.** Keep go2engle's working chat, inline edit and actions, and spend the new work on the capabilities above.
7. **Semantic context.** Agents and prompts use the Smart Connections index in-process, so related notes reach the model without a second embedding model or an extra process.

**Non-goals (for now)**

- Obsidian mobile. The CLI runtime needs a desktop OS.
- Other model providers or bring-your-own-key.
- Inline autocomplete while typing (Pierrad's plugin already covers this).
- A built-in embeddings or RAG index. Retrieval reuses Smart Connections' index, or comes in through MCP servers.
- Multi-user or shared sessions.

## High-level requirements

These are product-level statements. Each one is detailed later as requirements and scenarios in the capability spec it points to.

| ID | Requirement | Capability |
| --- | --- | --- |
| FR-1 | The plugin starts, monitors and stops the Copilot CLI runtime and reports when it is missing, outdated or signed out. | runtime-connection |
| FR-2 | The user can send a prompt, see the reply stream in, and cancel a running turn at any time. | chat-session |
| FR-3 | The user can pick the model per conversation. | chat-session |
| FR-4 | The chat shows tool calls, MCP calls and sub-agent activity while they run. | chat-session |
| FR-5 | The user can edit an earlier prompt and resend it, regenerate a reply, and copy a reply or insert it into a note. | chat-controls |
| FR-6 | Conversations persist across restarts and can be listed, renamed, switched and deleted. | conversation-history |
| FR-7 | The user can add the active note, the selection or any note (`@note`) to a prompt as context. | vault-context |
| FR-8 | Custom agents are loaded from a vault folder, selectable per conversation, and available for delegation. | custom-agents |
| FR-9 | MCP servers (stdio and HTTP/SSE) are configured per vault, can be enabled or disabled, and show their status. | mcp-servers |
| FR-10 | Every tool call that is not allowed by policy asks the user first (allow once, allow for this session, deny). | tool-permissions |
| FR-11 | The agent can read, search and write vault notes through scoped tools. Writes show a diff and can be undone. | vault-tools |
| FR-12 | Inline edit and the action palette keep working, with built-in and custom actions. | editor-actions |
| FR-13 | When Smart Connections is installed, agents get semantic search and related-note tools backed by its index, and prompts can carry related notes as removable context chips. Without it, the plugin works and says why the tools are missing. The integration is configured in the plugin settings (see the settings table below). | semantic-context |
| FR-14 | The plugin writes diagnostic logs to a file. The settings tab offers two options: the log-file path and the log level (error, warn, info, debug). The default level is info, and changes apply without restarting Obsidian. Logs never contain tokens or credentials. | diagnostics-logging |
| FR-15 | Settings persist across restarts, start from defaults, are validated, and carry over when a new version renames or removes an option. A changed setting takes effect without a restart. The settings tab has one section per capability and hides sections that don't apply. | plugin-settings |

**Plugin settings so far**

Each setting belongs to the capability that uses it. Defaults marked "proposed" still need a decision.

| Setting | Values | Default | Capability |
| --- | --- | --- | --- |
| Log-file path | file path | open question | diagnostics-logging |
| Log level | error, warn, info, debug | info | diagnostics-logging |
| Smart Connections integration | on, off | on when Smart Connections is installed (proposed) | semantic-context |
| Semantic tools for agents | on, off | on (proposed) | semantic-context |
| Auto-attach related notes to prompts | on, off | off (proposed) | semantic-context |
| Related notes per prompt | 1 to 20 | 5 (proposed) | semantic-context |
| Minimum similarity | 0 to 1 | 0.5 (proposed) | semantic-context |
| Match level | notes, blocks, both | blocks (proposed) | semantic-context |
| Excluded folders | list of vault folders | none | semantic-context |
| Max size of attached related context | characters | 8,000 (proposed) | semantic-context |

**Non-functional**

- **Platforms:** Obsidian desktop on macOS, Windows and Linux.
- **Versions:** the SDK and CLI versions are pinned and checked at startup. The SDK is in public preview, so upgrades are deliberate changes.
- **Responsiveness:** starting the runtime never blocks Obsidian's startup. The chat view shows the runtime state instead.
- **Secrets:** tokens and MCP credentials are not stored in plain text in plugin data where the OS keychain is available.
- **Testability:** domain logic (chat state, policies, agent and MCP config parsing) sits behind interfaces and runs in unit tests without Obsidian or the CLI.
- **Licensing:** the fork respects the upstream licence and keeps attribution.

## Capability breakdown

The project splits into 13 capabilities. Each is one OpenSpec spec folder, named as in the first column. Six already exist in go2engle's code, fully or partly, and get a baseline spec first; seven are new.

| Capability (spec) | Owns | Leaves to others | Depends on | Origin |
| --- | --- | --- | --- | --- |
| `plugin-settings` | Settings storage and defaults, migration when options are renamed or removed, a validation framework with fallback for broken data, change events so settings apply live, the settings tab structure (one section per capability, hidden when not applicable) | The individual options, their meaning and defaults (each capability owns its own section) | none | Inherited (partial), extend |
| `diagnostics-logging` | One logger used by every capability, log levels (error, warn, info, debug, default info), file sink at the configured path, the two logging settings applied live, redaction of tokens and credentials, a clear error when the path is not writable | What each capability logs and when (each owns its own log points) | plugin-settings | New |
| `runtime-connection` | Finding the CLI (bundled or on PATH), `CopilotClient` lifecycle, version check, sign-in status, restart after a crash | Anything about sessions | diagnostics-logging | Inherited, extend |
| `chat-session` | Creating and resuming a session per conversation, send and stream, cancel (`abort()`), model choice, showing tool, MCP and sub-agent events | Message-level actions, persistence | runtime-connection | Inherited, extend |
| `chat-controls` | Edit and resend, regenerate, copy, insert into note, delete a message, the rule for what happens to the turns after an edited prompt | Session mechanics | chat-session, conversation-history | New |
| `conversation-history` | Saving conversations, listing, switching, renaming, deleting, resuming after a restart | Rendering | chat-session | Inherited, extend |
| `vault-context` | Active note and selection as context, `@note` mentions, context chips, attachments, size limits | Tools the agent calls itself | chat-session | Inherited (partial), extend |
| `custom-agents` | Agent definition format and folder, validation, agent picker, preselected agent, per-agent tool and MCP scoping, delegation | Running MCP servers | chat-session, mcp-servers | New |
| `mcp-servers` | MCP config file and format, stdio and HTTP/SSE servers, enable and disable, status display, env vars and credentials | Approving individual calls | runtime-connection | New |
| `tool-permissions` | Permission hook handling, approval dialog, allow once or for the session, deny, default policy per tool kind, audit of decisions | What the tools do | chat-session | New |
| `semantic-context` | One adapter to Smart Connections' Smart Environment (detection, readiness, version check), read-only SDK tools (`semantic_search`, `related_notes`, block retrieval), related notes added to prompts as context chips, dragging notes from the Connections view into chat, fallback when the plugin is absent, the integration settings | Building or updating embeddings (Smart Connections owns the index), writing links | vault-context, tool-permissions | New |
| `vault-tools` | Custom SDK tools to read, search and write notes, folder scoping, diff preview before writes, undo journal | Approval UI | tool-permissions | New |
| `editor-actions` | Inline edit (append or replace), action palette, built-in and custom actions, separate short-lived sessions for actions | Chat UI | runtime-connection, chat-session | Inherited, keep |

Settings are split in two: `plugin-settings` owns the shared machinery, and each capability owns its own options and its section of the settings tab. Plugin scaffolding (build, CI, release) is not a capability; it lives in `openspec/config.yaml` context and the repo.

How to apply this in OpenSpec: start with one change that writes baseline specs for the six inherited capabilities as they behave today, archive it, then build each new capability through one or more changes. Large ones such as `chat-session` and `custom-agents` will likely take two or three changes.

## Build order

Build in four milestones, with settings and logging first so every later capability can use them. Each ends at a gate you can demo, and M2 is the milestone that delivers the product's purpose.

```mermaid
flowchart LR
  subgraph M0["M0 Baseline — spec what exists"]
    direction TB
    ps[plugin-settings] --- dl[diagnostics-logging] --- rc[runtime-connection] --- cs[chat-session] --- ch[conversation-history] --- ea[editor-actions]
  end
  subgraph M1["M1 Chat controls — make chat complete"]
    direction TB
    cc[chat-controls] --- vc[vault-context]
  end
  subgraph M2["M2 Agents and MCP — the core new value"]
    direction TB
    ms[mcp-servers] --- tp[tool-permissions] --- ca[custom-agents] --- sc[semantic-context]
  end
  subgraph M3["M3 Vault writes — safe agent edits"]
    direction TB
    vt[vault-tools]
  end
  M0 -->|"Gate: baseline specs archived, tests green"| M1
  M1 -->|"Gate: chat usable for daily notes work"| M2
  M2 -->|"Gate: agent calls an MCP tool after approval"| M3
  M3 -->|"Gate: agent edits a note with diff and undo"| Done((Done))
```

`tool-permissions` comes before `custom-agents` inside M2, so no agent runs MCP tools without approval. The semantic-context capability also sits in M2: its tools are read-only, so the permission policy can allow them without asking. `vault-tools` waits until M3 because it needs the permission layer and the undo journal together.

## Open questions and risks

The answers change the scope of several specs, so settle them before writing the specs they affect.

**Open questions**

- [ ] Ship the CLI with the plugin (the `@github/copilot` platform binaries, pinned) or use the user's `copilot` on PATH? Affects `runtime-connection`.
- [ ] Edit and resend: start a new session and replay the history up to the edited prompt, or fork a saved transcript? First check what the current SDK supports. Affects `chat-controls`.
- [ ] Agent file format: reuse Copilot's `.agent.md` (frontmatter plus prompt) so the same agents work in VS Code? Affects `custom-agents`.
- [ ] MCP config: its own JSON file in the vault, or the VS Code `mcp.json` format so servers can be shared? Affects `mcp-servers`.
- [ ] Sign-in: rely on `copilot login`, or add a device-flow sign-in inside the plugin? Affects `runtime-connection`.
- [ ] Fork go2engle's plugin, or start fresh and copy selected parts? Check the upstream licence and code quality first.
- [ ] Personal use only, or publish to the Obsidian community plugin list? Publishing adds review rules and support work.
- [ ] Which Smart Connections and Smart Environment versions to support first, and how the plugin reaches the Smart Environment instance (it has no documented public API). Affects `semantic-context`.
- [ ] Logging details: the default log-file path (inside the plugin folder or outside the vault), whether files rotate or have a size cap, and whether the CLI's own log level follows the plugin's setting. Affects `diagnostics-logging`.

**Risks**

| Risk | Mitigation |
| --- | --- |
| The SDK is in public preview, so its API and events may change | Pin versions, wrap the SDK in one adapter, keep upgrades as explicit changes |
| Upstream code is vibe coded and may not be structured for extension | Write the baseline specs first and refactor behind them before adding features |
| Agents with write tools can damage notes | Approval by default, scoped folders, diff preview and an undo journal (`tool-permissions`, `vault-tools`) |
| Obsidian's Electron cannot run as Node, so the CLI must be a separate binary | Handle this in `runtime-connection`, with clear errors per OS |
