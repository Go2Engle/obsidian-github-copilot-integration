# Design

## Context

See proposal.md (Why). Today two places create sessions, each with `permissions: { onRequest: approveAll }` and no `workingDirectory`: `ChatSessionManager.getOrCreateSession` (`src/chatSession.ts:37-49`) and `executeAction` (`src/main.ts:674-686`). The client is built in `initializeCopilotClient` with `RuntimeConnection.forSpawnedTcp` (Windows) or `forSpawnedStdio` (macOS/Linux) and `{ path, env }` (`src/main.ts:428-434`). Without `workingDirectory` the SDK uses `process.cwd()` for the CLI process.

The two policy decisions (deny by default, location of the working directory) span several capabilities and are recorded in [ADR 0009](../../../docs/adr/0009-deny-tools-and-own-working-directory.md). This design covers only how they are built.

## Goals / Non-Goals

**Goals:**
- One permission handler and one working-directory value, shared by chat and editor actions, so `tool-permissions` and `runtime-connection` later replace one place each.
- Both are pure functions that run in unit tests without Obsidian, the SDK or the file system.

**Non-Goals:**
- Extracting a runtime manager or session factory (that is `runtime-connection`/`chat-session` work in M0).
- Any UI.

## Decisions

### A new module `src/sessionPolicy.ts`

It exports:
- `denyAllTools: PermissionHandler`, which returns `{ kind: 'reject', feedback: '<text>' }` for every request. Typed against the SDK's `PermissionHandler` with a type-only import, so the module has no runtime dependency on the SDK.
- `getWorkspaceDirectory({ platform, env, homedir })`, which returns the absolute path from ADR 0009. Inputs are injected so tests can cover all three OSes on any machine. Callers pass `process.platform`, `process.env` and `os.homedir()`.
  - Windows: `env.LOCALAPPDATA`, falling back to `<homedir>\AppData\Local` when it is missing. Built with `path.win32.join`.
  - Linux and other non-Windows, non-macOS platforms: `env.XDG_STATE_HOME` if it is set and absolute, else `<homedir>/.local/state`. Built with `path.posix.join`.
  - macOS: `<homedir>/Library/Application Support`.
  - The plugin id comes from a constant shared with the module (`copilot-agents`); the paths are not derived from `this.manifest.id` at runtime, so the ADR's paths stay fixed even in a dev vault with a renamed id.

Alternative: put both into `main.ts`. Rejected because `main.ts` already mixes concerns (review, section 2) and tests would have to load the whole plugin.

### Where the values are applied

- `initializeCopilotClient`: after resolving the CLI path, call `fs.mkdirSync(dir, { recursive: true })`. On error, show a notice naming the directory and the error message and return without creating a client, the same way a missing CLI is handled. Then pass `workingDirectory: dir` in `processOptions` for both TCP and stdio.
- `ChatSessionManager.getOrCreateSession` and `executeAction`: replace `approveAll` with `denyAllTools` and add `workingDirectory` to `createSession`. The directory value is kept on the plugin (`plugin.workspaceDirectory`) after it is created, so sessions use exactly the directory the client was started with.
- Remove the `approveAll` imports from both files.

Setting it on the process and on each session is redundant today. It is done on purpose: the session option is the one the SDK documents for tool operations, and the process option keeps the CLI's own cwd away from `/`.

### Platform notes

- The path is computed in the Obsidian process, which has the full `process.env`. The restricted CLI environment (`getCopilotCliEnvironment`, review F10) does not affect it.
- Windows (TCP) and macOS/Linux (stdio) take the same `workingDirectory` option; there is no transport difference.
- The SDK checks that the working directory exists and can be entered before spawning (`startCLIServer`). Creating it first turns that SDK error into the plugin's own notice.

## Risks / Trade-offs

- [Some built-in tools may run without a permission request, e.g. reads inside the working directory] → the working directory is empty and outside the vault. Task 3.2 checks this manually against CLI 1.0.117.
- [Users who relied on tools (e.g. the "Generate code" action creating files) lose that] → intended; the proposal names it as the visible effect, and the release notes must say so.
- [The model may still try tools and waste a turn] → the rejection feedback tells it tools are unavailable.
- [Managed (enterprise) settings: `approveAll` threw when managed settings were on; a plain reject does not] → no regression; rejection is always allowed.

## Migration Plan

No data migration. Rollback is reverting the change. The created directory is empty and can stay.
