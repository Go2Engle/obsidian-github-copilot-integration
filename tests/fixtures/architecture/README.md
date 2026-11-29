# Architecture rule fixtures

Inputs for `tests/architecture-rules.test.cjs`, which lints this folder with the repo's `eslint.config.mjs` and this folder as ESLint's `cwd`. `src/` here mirrors the ADR 0011 layout. These files are never compiled or run: `npm run lint` ignores `tests/fixtures/`, `tsc` includes only the repo's `src/`, and `node --test` only runs `*.test.*` files.

Each `forbidden.ts` has one forbidden import per line; the test names every line it expects to be reported. `allowed.ts` and `main.ts` must produce no architecture errors.
