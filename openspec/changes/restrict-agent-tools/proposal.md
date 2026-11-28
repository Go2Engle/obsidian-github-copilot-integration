# Proposal

## Why

Every Copilot session the plugin creates (chat and editor actions) approves every tool request (`approveAll`) and runs in Obsidian's own process working directory, which on macOS is usually `/`. The agent can run shell commands and write files on the user's machine without asking, and the full active note goes into each chat prompt, so text in a note can steer those tool calls (review finding F1, `docs/reviews/2026-11-28-codebase-review.md`). This breaks product goal 5 ("safe by default") and has to be closed before anything else is built on the sessions.

## What Changes

- Every tool permission request from any plugin session is rejected, with feedback telling the model that tools are not available in this plugin yet. This replaces `approveAll` in chat sessions and editor-action sessions. It is an interim policy until `tool-permissions` delivers the approval dialog (M2).
- The Copilot CLI process and every session run in a dedicated, plugin-owned working directory outside the vault, instead of Obsidian's process working directory. If that directory cannot be created, the plugin does not start the CLI and says why.
- A new ADR (0009, Proposed) records the interim deny-by-default policy and the working-directory location, since both constrain `tool-permissions`, `vault-tools`, `custom-agents` and `mcp-servers` later.
- Visible effect: replies that would have used a tool now come back without it (the model explains it cannot run tools). No tool runs at all.

Out of scope:
- An approval dialog, per-tool policies, "allow for session" or an audit log (all `tool-permissions`, M2).
- Vault read/write tools (`vault-tools`, M3).
- Restricting which tools the model sees (`availableTools`/`excludedTools`); see design.md.
- The other review findings (F2–F25), including the full-note context injection (F15) and the CLI environment allowlist (F10).

Settings and logging: no settings are added or changed. No new log output; `diagnostics-logging` does not exist yet, and denials are not logged beyond what the SDK already does.

## Capabilities

### New Capabilities
- `tool-permissions`: the interim rule that every tool permission request is denied while no approval UI exists. The capability's full scope (approval dialog, policies, audit) comes in M2.
- `chat-session`: the working directory that Copilot sessions and the CLI run in. The baseline change adds the existing session behaviour to this spec separately.

### Modified Capabilities
- None. No main specs exist yet (`openspec/specs/` is empty); the baseline change for inherited capabilities has not been archived.

## Impact

- Code: `src/chatSession.ts` (session options), `src/main.ts` (`executeAction` session options, `initializeCopilotClient` connection options), one new small module for the permission handler and the working-directory path.
- SDK: uses `RuntimeConnection.forSpawnedStdio/forSpawnedTcp({ workingDirectory })` and `createSession({ workingDirectory, permissions.onRequest })`, both in `@microsoft/copilot-sdk` 2.0.4. No SDK version change and no `build.js` patch change.
- File system: creates one empty directory per OS outside the vault (paths in ADR 0009).
- Tests: new unit tests for the handler and the path function; `tests/model-catalog.test.cjs` needs a stub for the new local import.
- Docs: `docs/adr/0009-…` (new), `docs/adr/README.md`, `docs/architecture.md` (new module, data flow).
