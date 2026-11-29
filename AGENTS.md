# AGENTS.md

Guidance for AI coding agents (GitHub Copilot, Claude Code, Codex, …) working in this repository. Keep this file short: it is loaded on every task. Architecture details live in `docs/architecture.md`.

## Project

Obsidian desktop plugin that runs GitHub Copilot inside the vault. It talks to a locally installed Copilot CLI through `@microsoft/copilot-sdk` (v2; formerly `@github/copilot-sdk`). Desktop only; must work on Windows, macOS and Linux.

## Where things are

| Document | Answers |
|---|---|
| `docs/product-spec.md` | Where the product is going: goals, capabilities, build order |
| `docs/architecture.md` | How the code is built today |
| `docs/adr/` | Why: decisions that span capabilities or constrain future changes |
| `openspec/specs/` | What the plugin does, one spec per capability |
| `openspec/config.yaml` | Rules for OpenSpec artifacts |

## Commands

```bash
npm install              # Install dependencies
npm test                 # node --test tests/ (also runs in CI)
npm run lint             # ESLint: ADR 0011 dependency rules (errors) + recommended rules (runs in CI)
npm run typecheck        # tsc --noEmit (runs in CI)
npm run test:integration # Opt-in tests against the installed Copilot CLI (needs copilot login; not in CI)
npm run build            # Build + copy to the local dev vault (needs copy-to-obsidian.sh)
npm run build:release    # Production build only (used by CI)
npm run dev              # Watch mode with auto-copy to the vault
```

Local setup: copy `copy-to-obsidian.sh.sample` to `copy-to-obsidian.sh` and set the vault path. Use a dedicated dev vault.

## Pitfalls

- **SDK patches:** `build.js` patches the bundled SDK and `vscode-jsonrpc` (no `process.env` fallback for the CLI environment, no `XDG_RUNTIME_DIR` read, Windows `.cmd`/`.bat` shims via `cmd.exe /c`). The build fails if a patch stops matching; re-check them after every SDK update.
- **SDK ↔ CLI versions:** v2 SDK speaks protocol 4 and needs CLI ≥ 1.0.117. Always use a spawned connection with an explicit CLI `path` and `env` and `mode: 'coding-agent'`. Never omit `runtime`: the v2 default loads a native in-process runtime (needs `koffi`); without a `path` the SDK downloads its own runtime.
- **Transport per OS:** Windows uses TCP (`RuntimeConnection.forSpawnedTcp`), macOS/Linux use stdio (`RuntimeConnection.forSpawnedStdio`).
- **Externals:** `obsidian`, `electron`, `@codemirror/state`, `@codemirror/view` (provided by Obsidian) and `koffi` (unused in-process transport) are not bundled.
- **Architecture lint:** `eslint.config.mjs` has one rule block per folder (`src/core/`, `src/adapters/`, `src/ui/`). A new top-level folder under `src/` gets no rules until you add a block for it, and a case in `tests/architecture-rules.test.cjs`.
- **Tests:** tests transpile `src/*.ts` with TypeScript and replace imports with stubs. A new local import in `main.ts` or `chatView.ts` needs a stub in the test file.

## Manual checks in Obsidian

Agents run manual checks themselves through the official Obsidian CLI (`obsidian`, Obsidian 1.12+, enabled in Settings → General → Command line interface) against the running dev vault. The human only confirms what cannot be checked this way.

- **Dev vault only.** The dev vault is the one `copy-to-obsidian.sh` copies into. Before any check, confirm the open vault is the dev vault (e.g. `obsidian eval code="app.vault.getName()"`); if it is not, stop and ask. Never run checks against another vault.
- **Loop:** `npm run build` → `obsidian plugin:reload id=copilot-agents` → act (`obsidian eval code="…"`, commands) → verify (`obsidian dev:errors`, `obsidian dev:console level=error`, `obsidian dev:screenshot path=…`, DOM queries through `eval`).
- **`eval` runs arbitrary code inside Obsidian.** Use it to drive the plugin's UI and read state; never to change settings, delete files or touch files outside the dev vault.
- **Behaviour of the Copilot CLI itself** (e.g. which tools ask for permission) is checked with the opt-in integration tests (`npm run test:integration`, needs the installed CLI and `copilot login`), not through Obsidian.
- Record what was checked and how in the change's `tasks.md`, so the check can be repeated.

## Workflow (OpenSpec)

- Plan and build changes with OpenSpec; use the skills (`openspec-propose`, `openspec-apply-change`, `openspec-verify-change`, `openspec-archive-change`, `openspec-explore`) rather than editing specs ad hoc.
- Specs live in `openspec/specs/<capability>/spec.md`, named exactly as in the product spec.
- Before archiving a change, run the verify workflow (`openspec-verify-change`), and again after every fix. Archive only when it reports no critical issues and every warning is fixed or accepted by the human.
- Agents fix critical issues and warnings themselves (code and tests, or the artifacts via `openspec-update-change` when the spec or design was wrong). Only the human accepts a warning without a fix; record it with its reason in `tasks.md`.
- A decision in a change's `design.md` that affects more than one capability or constrains future changes becomes an ADR in `docs/adr/`; `design.md` links to it.
- Place code per the target architecture (`docs/architecture.md`, ADR 0011): `src/core/` imports nothing from Obsidian, the SDK, CodeMirror or Node; outside systems live in `src/adapters/`; Obsidian UI in `src/ui/`; `main.ts` wires them. `npm run lint` enforces these rules (`eslint.config.mjs`). Move existing code into this structure when a change touches it.
- When a change alters structure, update `docs/architecture.md` in the same change.
- Before refactoring code that baseline requirements cover, add tests for the requirements it touches against the current code, then move the code.

## Releases

GitHub Actions (`.github/workflows/main.yml`) runs on pushes to `main` or `release/**` that change `package.json` or `manifest.json`. It reads the version from `manifest.json`, builds, tags and uploads `dist/main.js`, `manifest.json`, `styles.css`.

- Final releases (`1.5.0`): from `main` only, as a draft to review and publish.
- Release candidates (`1.5.0-rc.N`, `-dev.N`): from a `release/x.y` branch, published as a GitHub pre-release for BRAT testers. The workflow fails if a pre-release version reaches `main`.
- Bump `manifest.json` and `package.json` together; a new RC number for every build. Do not bump versions inside OpenSpec changes.
