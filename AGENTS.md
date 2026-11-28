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
- **Tests:** tests transpile `src/*.ts` with TypeScript and replace imports with stubs. A new local import in `main.ts` or `chatView.ts` needs a stub in the test file.

## Workflow (OpenSpec)

- Plan and build changes with OpenSpec; use the skills (`openspec-propose`, `openspec-apply-change`, `openspec-archive-change`, `openspec-explore`) rather than editing specs ad hoc.
- Specs live in `openspec/specs/<capability>/spec.md`, named exactly as in the product spec.
- A decision in a change's `design.md` that affects more than one capability or constrains future changes becomes an ADR in `docs/adr/`; `design.md` links to it.
- When a change alters structure, update `docs/architecture.md` in the same change.

## Releases

GitHub Actions (`.github/workflows/main.yml`) runs on pushes to `main` or `release/**` that change `package.json` or `manifest.json`. It reads the version from `manifest.json`, builds, tags and uploads `dist/main.js`, `manifest.json`, `styles.css`.

- Final releases (`1.5.0`): from `main` only, as a draft to review and publish.
- Release candidates (`1.5.0-rc.N`, `-dev.N`): from a `release/x.y` branch, published as a GitHub pre-release for BRAT testers. The workflow fails if a pre-release version reaches `main`.
- Bump `manifest.json` and `package.json` together; a new RC number for every build. Do not bump versions inside OpenSpec changes.
