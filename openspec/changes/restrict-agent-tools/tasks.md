# Tasks

## 1. Session policy module

- [ ] 1.1 Add `src/sessionPolicy.ts` with `denyAllTools` (returns `{ kind: 'reject', feedback }` for every request) and `getWorkspaceDirectory({ platform, env, homedir })` as described in design.md; verify `npx tsc --noEmit` passes
- [ ] 1.2 Add `tests/session-policy.test.cjs` covering: rejection for several request kinds (shell, write, read, url) with the feedback text; the macOS, Windows (with and without `LOCALAPPDATA`) and Linux (with `XDG_STATE_HOME`, without it, and with a relative value) paths; verify `npm test` passes
- [ ] 1.3 Run `npm test` and `npm run build:release`; both pass

## 2. Apply the policy to the client and all sessions

- [ ] 2.1 In `initializeCopilotClient` (`src/main.ts`), compute the workspace directory, create it with `mkdirSync(..., { recursive: true })`, show a notice naming the directory and error and return without a client on failure, store it on the plugin, and pass `workingDirectory` in the TCP and stdio connection options; verify with a test in `tests/model-catalog.test.cjs` that the connection options contain `workingDirectory` and that a failing `mkdirSync` leaves `copilotClient` null and raises the notice
- [ ] 2.2 In `executeAction` (`src/main.ts`) and `ChatSessionManager.getOrCreateSession` (`src/chatSession.ts`), replace `approveAll` with `denyAllTools`, add `workingDirectory`, and remove the `approveAll` imports; verify `grep -rn approveAll src/` finds nothing
- [ ] 2.3 Add a `./sessionPolicy` entry to the stub map in `tests/model-catalog.test.cjs` (load the real module through `loadSource`) and a test that a chat session is created with `denyAllTools` and the workspace directory; verify `npm test` passes
- [ ] 2.4 Run `npm test` and `npm run build:release`; both pass

## 3. Docs and manual check

- [ ] 3.1 Update `docs/architecture.md`: add `src/sessionPolicy.ts` to the source files, and note the deny-by-default handler and working directory in the runtime model; verify the file names the module and links ADR 0009
- [ ] 3.2 Manual check in the dev vault on macOS with CLI 1.0.117: ask chat to "run `ls ~` and show the output" and run the "Generate code" action asking it to save a file; verify no command runs, no file is written, the reply completes, and `ps`/`lsof` shows the CLI's cwd is the workspace directory. Note any tool that ran without a permission request in the change before archive
- [ ] 3.3 Run `npm test` and `npm run build:release`; both pass

## Workflow follow-up

- Set ADR 0009 to Accepted when the change is archived.
- Mention in the next release notes that tools are disabled until the approval dialog ships.
- Repeat check 3.2 on Windows (TCP) and Linux before the next final release.
