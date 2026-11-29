# Design

## Context

See proposal.md (Why). Today:

- `src/` has no `core/`, `adapters/` or `ui/` folders yet. All modules sit directly in `src/`, and the folder rules have nothing to check on today's code. The rules exist so that the refactor changes fail lint the moment they break a boundary.
- There is no ESLint. `tsc --noEmit` passes on today's code (`tsconfig.json` includes only `src/`).
- `.gitignore` ignores `*.js` except `build.js` and `watch-and-copy.js`, so new tooling files use `.mjs` or `.cjs`.
- `package-lock.json` is committed and in sync (`npm ci --dry-run` succeeds).
- The release workflow uses Node 20 and runs `npm install`, `npm test`, `npm run build:release`.
- `eslint-plugin-import` 2.32 supports ESLint up to 9 only. `eslint-plugin-import-x` 4.18 supports ESLint 10.

## Goals / Non-Goals

**Goals:**
- Every dependency rule in the `docs/architecture.md` table is a lint error, and a test shows that each one fires.
- `npm run lint` passes on today's code without changing it.
- One CI workflow runs the same checks an agent runs locally.

**Non-Goals:**
- Type-aware lint rules (`parserOptions.project`). They are slower and not needed for import rules.
- Linting `build.js`, `watch-and-copy.js` and `tests-integration/`. Only `src/` and `tests/` are in scope, plus the lint config itself.

## Decisions

### Tool versions

ESLint 10.16.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.74.0 (parser and plugin, supports TypeScript 5.9), `globals` 17.14.0. All pinned exactly in `devDependencies`. ESLint 10 needs Node ≥ 20.19, which `actions/setup-node` with `node-version: 20` installs.

### Rule set per folder

Two rules do the work, and both are errors:

- **`@typescript-eslint/no-restricted-imports`** for package names. This is the typescript-eslint version of the core rule. It also catches `import x = require('…')` and does not exempt `import type` (`allowTypeImports` stays `false`).
- **`architecture/folder-boundaries`**, a local rule in `eslint-rules/folder-boundaries.mjs`, for relative imports between folders.

| Files | Forbidden packages (`no-restricted-imports`) | Forbidden folders (`folder-boundaries`) | Other |
|---|---|---|---|
| `src/core/**` | `obsidian`, `@microsoft/copilot-sdk` (and subpaths), `@codemirror/*`, `node:*`, every bare Node built-in name (`fs`, `fs/promises`, `path`, `child_process`, `os`, …) | `src/adapters/**`, `src/ui/**` | `no-restricted-syntax`: no `import()` expressions, no `import('…')` types, no `require()` |
| `src/adapters/<system>/**` | none | `src/ui/**`, `src/adapters/<other>/**` | — |
| `src/ui/**` | `@microsoft/copilot-sdk` (and subpaths) | `src/adapters/**` | — |
| `src/main.ts` and other files directly in `src/` | none | none | — |

The bare built-in names come from `require('node:module').builtinModules` (names without the `node:` prefix), so the list stays complete as Node adds modules.

`import()` and `import('…')` types are not covered by `no-restricted-imports`. A type like `type App = import('obsidian').App` would slip past the type-only ban. Core has no use for dynamic imports or `require`, so `no-restricted-syntax` forbids all three in core rather than matching their sources.

Files directly in `src/` (today's modules) are not restricted. They move into the folders in later changes. This is how "move code when a change touches it" (ADR 0011) works without breaking lint today. They are not restricted as import targets either. An import from `core/`, an adapter or `ui/` into `main.ts` or a flat module is not reported, although the table's "May import" column is narrower. Closing that gap is a follow-up for the migration changes, once the flat modules are gone.

### Why a local rule for folder boundaries

`folder-boundaries` resolves each relative import source (`import`, `import type`, `export … from`, `import x = require()`, `import()`, `import('…')` types) against the importing file. It works out the folder of both ends relative to ESLint's `cwd` (`core`, `adapters/<system>`, `ui`, or other) and reports the forbidden pairs from the table. It needs no module resolver, because only the target folder matters, not the target file.

Alternatives:
- `import/no-restricted-paths` (`eslint-plugin-import`): does not support ESLint 10.
- `import-x/no-restricted-paths`: works, but zones are static paths. "No other adapter" needs one zone per adapter by name (`sdk`, `obsidian`, `smart-connections`, `node`), and every new adapter would need a config edit. It also needs a resolver set up for `.ts` files.
- `eslint-plugin-boundaries`: can express "same system" with captures, but it is a large plugin with its own concepts and a resolver, all for three rules.
- `no-restricted-imports` patterns on relative paths (`../ui/*`, `../../ui/*`): depend on folder depth and cannot express "another adapter".

The local rule is about 60 lines, has no dependencies, covers any adapter folder automatically, and the fixture test below covers every branch.

### General rules

Base: `@eslint/js` `recommended` and `typescript-eslint` `recommended` (not type-checked) for `src/**/*.ts`. For `tests/**/*.cjs`: `@eslint/js` `recommended`, `sourceType: 'commonjs'`, Node globals. `eslint.config.mjs` and `eslint-rules/*.mjs` get `recommended` with Node globals. Any rule from these sets that reports a finding on today's code would be set to `warn` and listed here as a follow-up for the refactor changes.

Result during apply (task 1.4): ESLint 10.16.0 lints 19 files (10 in `src/`, 7 in `tests/`, 2 tooling files) and reports **no findings**. No rule is turned off or set to `warn`. A probe confirms that the sets are active (`any` and an unused variable in a `src/*.ts` file are reported as errors). So there are no general-rule follow-ups. Type-checked rules (`recommendedTypeChecked`) are left for a later change.

Ignored: `dist/`, `main.js`, `node_modules/`, `build.js`, `watch-and-copy.js`, `tests-integration/`, `tests/fixtures/`.

### Proving the rules work

`tests/architecture-rules.test.cjs` creates `new ESLint({ cwd: <fixture root>, overrideConfigFile: <repo>/eslint.config.mjs })` and lints `tests/fixtures/architecture/`. The fixture root mirrors the target layout:

```
tests/fixtures/architecture/src/
  core/        allowed.ts, forbidden.ts, other.ts
  adapters/a/  allowed.ts, forbidden.ts, own.ts
  adapters/b/  thing.ts
  ui/          allowed.ts, forbidden.ts
  main.ts      imports everything
```

Every forbidden import from the table is on its own line in a `forbidden.ts`. That includes `import type` from the SDK in core, `node:fs` and bare `fs` in core, `export … from`, `import('obsidian')` types in core, and `adapters/a` → `adapters/b`. The test lists each case as (file, import text) and checks that ESLint reports an error on exactly that line from one of the architecture rules. It counts only errors from the three architecture rule IDs (`architecture/folder-boundaries`, `@typescript-eslint/no-restricted-imports`, `no-restricted-syntax`). The fixtures are minimal snippets, so general rules (unused variables, `require` imports) report errors in them on purpose and are not what the test checks. A `forbidden.ts` must have no architecture errors on lines outside its list, and the `allowed.ts` files and `main.ts` must have none at all. Each list must also match its fixture line for line, so a case can't be dropped from one without the other. Allowed imports include core → core, adapter → core, adapter → its own folder, adapter → SDK and `obsidian`, ui → core, `obsidian`, `@codemirror/view`.

With `cwd` set to the fixture root, the `src/**` blocks and the local rule apply there as they do in the repo. The fixtures stay out of other tools: `npm run lint` ignores `tests/fixtures/`, `node --test tests/` picks up only `*.test.*` file names, and `tsc` includes only `src/`.

### CI

`.github/workflows/ci.yml`, on `push` (all branches) and `pull_request`, `permissions: contents: read`, one job on `ubuntu-latest`: checkout, `setup-node` (Node 20, npm cache), `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:release`. A branch with an open pull request runs twice (push and pull_request). That is the accepted cost of running on every push. `concurrency` cancels older runs of the same workflow, event and ref, so a push run and a pull_request run do not cancel each other.

`main.yml` switches `npm install` to `npm ci`. Nothing else in it changes.

### No new ADR

This change carries out ADR 0011's last decision ("enforced with ESLint per folder"). The local rule is how the folder part is enforced. It does not change which imports are allowed. ADR 0011 stays as it is.

## Risks / Trade-offs

- [The local rule is code we own] → It is small, has no dependencies, and the fixture test checks every forbidden pair and the allowed ones.
- [Folders are worked out relative to ESLint's `cwd`. Running ESLint from a subfolder would miss them] → `npm run lint` and CI run from the repo root. Editor integrations use the workspace root. Documented in the rule's header.
- [A new top-level folder under `src/` (beyond `core`, `adapters`, `ui`) gets no rules] → AGENTS.md pitfall: it needs a rule block.
- [Core can still use Node globals such as `process` or `Buffer` without importing them] → Not an import. Out of scope here; the core modules' tests run without those.
- [Imports from the target folders into `main.ts` or flat `src/` modules are not checked] → Follow-up for the migration changes (see Rule set per folder).
- [Later changes add warnings that nobody reads] → Lint reports no warnings today. A later change can add `--max-warnings 0` to `npm run lint` to keep it that way.
- [The Node built-in list depends on the Node version running ESLint] → Local and CI Node versions differ slightly, but every common module is in both lists.

## Migration Plan

Dev tooling only. Rollback: revert the commit. The plugin bundle does not change.
