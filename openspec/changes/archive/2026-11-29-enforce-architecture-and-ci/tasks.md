# Tasks

## 1. ESLint setup and architecture rules

- [x] 1.1 Add `eslint`, `@eslint/js`, `typescript-eslint` and `globals` as exact-version dev dependencies (versions in design.md) and the scripts `"lint": "eslint ."` and `"typecheck": "tsc --noEmit"`; verify `npm ls eslint typescript-eslint @eslint/js globals` shows the pinned versions
- [x] 1.2 Add `eslint-rules/folder-boundaries.mjs` (the local `architecture/folder-boundaries` rule from design.md); verify it loads through `eslint.config.mjs` (task 1.3) without errors
- [x] 1.3 Add `eslint.config.mjs` with the ignores, the general blocks for `src/**/*.ts`, `tests/**/*.cjs` and the tooling `.mjs` files, and one architecture block each for `src/core/**`, `src/adapters/**` and `src/ui/**` as in the design.md rule table; verify `npx eslint --print-config src/main.ts` shows no architecture restrictions and `npx eslint --print-config src/core/x.ts` shows them
- [x] 1.4 Run `npm run lint` on today's code, set each general rule that reports findings to `warn`, and fill in the General rules table in design.md (rule, files, number of findings); verify `npm run lint` exits 0 with no changes to `src/` or `tests/` code
- [x] 1.5 Add fixtures under `tests/fixtures/architecture/src/` (`core/`, `adapters/a/`, `adapters/b/`, `ui/`, `main.ts`) as in design.md, and `tests/architecture-rules.test.cjs`, which lints them through the ESLint Node API and checks each forbidden import from the table (including `import type` from the SDK in core, `node:fs` and bare `fs` in core, `import('…')` types in core, and `adapters/a` → `adapters/b`) is reported on its line, with no other architecture-rule errors, and that the allowed files and `main.ts` have no architecture-rule errors; verify `npm test` passes, and that the test fails when the core block is removed from the config (checked by hand, then restored)
  - Run 2026-11-29: 16 tests pass. Mutation checks, each restored afterwards: core block made to match no files → 2 fail; `folder-boundaries` made a no-op → 4 fail; `allowTypeImports: true` on the core SDK ban → 2 fail.
- [x] 1.6 Verify the fixtures stay out of the other tools: `npx eslint . -f json` lists no file under `tests/fixtures/`, `npm test` runs no fixture file, `npm run typecheck` passes
  - Run 2026-11-29: ESLint lints 20 files, none under `tests/fixtures/`; `npm test` output names no fixture file (62 tests = 46 existing + 16 new).
- [x] 1.7 Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build:release`; all pass

## 2. CI workflow

- [x] 2.1 Add `.github/workflows/ci.yml` (on `push` to all branches and `pull_request`; `contents: read`; Node 20 with npm cache; `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:release`; concurrency per ref); verify the YAML parses and the steps match design.md
  - Run 2026-11-29: both workflow files parse (Ruby YAML). Not verified locally: the steps on Node 20 (no Node 20 installed here; only Node 26.13.1). ESLint 10.16 needs Node ≥ 20.19, which `setup-node` `node-version: 20` resolves to. The first CI run on the branch is the check.
- [x] 2.2 In `.github/workflows/main.yml` replace `npm install` with `npm ci`, nothing else; verify `npm ci` succeeds locally from a clean `node_modules` and `git diff .github/workflows/main.yml` shows only that line
  - Run 2026-11-29: `rm -rf node_modules && npm ci` succeeds; the diff is the one line.
- [x] 2.3 Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build:release`; all pass

## 3. Docs

- [x] 3.1 Update `AGENTS.md`: `npm run lint` and `npm run typecheck` under Commands; the architecture rule under Workflow says `npm run lint` enforces it; a pitfall that a new top-level folder under `src/` needs a rule block in `eslint.config.mjs`; verify the three edits are present
- [x] 3.2 Update `docs/architecture.md`: replace "Enforced with ESLint … (follow-up tooling change)" with how the rules are enforced now (`eslint.config.mjs`, `no-restricted-imports`, the local `folder-boundaries` rule, the fixture test), and add CI to the Tests section; verify ADR 0011 is unchanged (`git diff docs/adr` is empty)
- [x] 3.3 Check the capability table in `docs/product-spec.md` is still accurate (no capability changes); run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build:release`; all pass
  - Run 2026-11-29: `docs/product-spec.md` already says build, CI and release are not a capability; no change. lint and typecheck clean, 62/62 tests, build complete.

## Workflow follow-up

- Run `openspec validate --strict` and the verify workflow; fix findings and re-verify.
- Archive the change once verify reports no critical issues and no open warnings.
- Commit on `chore/enforce-architecture-and-ci`; do not push.
