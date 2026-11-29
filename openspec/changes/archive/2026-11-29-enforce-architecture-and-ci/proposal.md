# Proposal

## Why

ADR 0011 sets dependency rules between `src/core/`, `src/adapters/`, `src/ui/` and `src/main.ts`, but nothing checks them yet. The refactor changes that come next will move code into those folders, and a rule that nobody checks gets broken quietly. Tests also run only in the release workflow, which starts only when `package.json` or `manifest.json` changes. Other pushes and pull requests are never tested (review finding F24).

## What Changes

- Add ESLint (flat config `eslint.config.mjs`, `typescript-eslint` parser, exact versions) with the ADR 0011 dependency rules as errors, one block per folder:
  - `src/core/**`: no `obsidian`, `@microsoft/copilot-sdk`, `@codemirror/*` or Node built-ins (`node:*` and bare names), and no imports from `src/adapters/` or `src/ui/`. Type-only imports count too.
  - `src/adapters/**`: no imports from `src/ui/` and none from another adapter folder.
  - `src/ui/**`: no `@microsoft/copilot-sdk` and no imports from `src/adapters/`.
  - `src/main.ts`: no restrictions.
- Add a small set of general rules that today's code already passes. Rules that would need code fixes are off or warnings, and are listed as follow-ups. None turned out to be needed (design.md, General rules).
- Lint `src/` and `tests/`. Add the scripts `npm run lint` and `npm run typecheck` (`tsc --noEmit`).
- Add `tests/architecture-rules.test.cjs`, which runs ESLint on fixture files under `tests/fixtures/architecture/` and checks that every forbidden import is reported and allowed imports are not. It runs under `npm test`.
- Add `.github/workflows/ci.yml`, which runs on every push and pull request: `npm ci`, lint, typecheck, tests, production build.
- Switch the release workflow from `npm install` to `npm ci`. The lockfile is in sync, so this changes nothing else.
- Update `AGENTS.md` (commands, the architecture rule is now checked by lint, a pitfall for new top-level `src/` folders) and `docs/architecture.md` (how the rules are checked, CI in the Tests section).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a tooling change. No capability behaviour changes, so the change sets `skip_specs: true`. It touches no settings (plugin-settings) and no log output (diagnostics-logging).

## Out of scope

- Fixing general lint findings in existing code. They become follow-ups for the refactor changes.
- Moving code into `src/core/`, `src/adapters/` or `src/ui/`.
- Changing what the release workflow does (triggers, version checks, tagging, assets). It only switches to `npm ci`.
- Running the integration tests in CI. They need the installed Copilot CLI and `copilot login`.
- Changing ADR 0011.

## Impact

- New dev dependencies: `eslint`, `@eslint/js`, `typescript-eslint`, `globals`, at exact versions. The plugin bundle does not change.
- New files: `eslint.config.mjs`, `eslint-rules/` (the local folder-boundary rule), `tests/architecture-rules.test.cjs`, `tests/fixtures/architecture/**`, `.github/workflows/ci.yml`.
- Changed: `package.json`, `package-lock.json`, `.github/workflows/main.yml` (`npm ci`), `AGENTS.md`, `docs/architecture.md`.
- `npm test` gains the architecture rule tests. CI fails on a broken folder rule, a type error, a failing test or a failing build.
