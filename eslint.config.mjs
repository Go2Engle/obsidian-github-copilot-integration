// ESLint flat config. Two jobs:
// 1. Enforce the ADR 0011 dependency rules (docs/architecture.md, Dependency
//    rules) as errors, one block per folder. A new top-level folder under src/
//    needs its own block here.
// 2. General rules: the recommended sets of @eslint/js and typescript-eslint
//    (not type-checked). Today's code passes them unchanged.
import { builtinModules } from 'node:module';
import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import folderBoundaries from './eslint-rules/folder-boundaries.mjs';

const architecture = { rules: { 'folder-boundaries': folderBoundaries } };

const SDK = '@microsoft/copilot-sdk';
const sdkBan = {
  paths: [{ name: SDK, message: 'Only src/adapters/sdk/ may use the Copilot SDK (ADR 0011).' }],
  patterns: [{ group: [`${SDK}/*`], message: 'Only src/adapters/sdk/ may use the Copilot SDK (ADR 0011).' }],
};

// Bare names of every Node built-in (fs, fs/promises, path, child_process, os, …).
const nodeBuiltins = builtinModules.filter((name) => !name.startsWith('node:') && !name.startsWith('_'));
const coreMessage = 'src/core/ must not depend on outside systems, not even for types (ADR 0011). Define a port instead.';

export default defineConfig(
  {
    ignores: [
      'dist/',
      'main.js',
      'node_modules/',
      'build.js',
      'watch-and-copy.js',
      'tests-integration/',
      'tests/fixtures/',
    ],
  },

  // --- General rules -------------------------------------------------------
  {
    files: ['src/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: ['tests/**/*.cjs'],
    extends: [js.configs.recommended],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    files: ['eslint.config.mjs', 'eslint-rules/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },

  // --- Architecture rules (ADR 0011) ---------------------------------------
  {
    files: ['src/core/**/*.ts'],
    plugins: { architecture },
    rules: {
      'architecture/folder-boundaries': 'error',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'obsidian', message: coreMessage },
            { name: SDK, message: coreMessage },
            ...nodeBuiltins.map((name) => ({ name, message: coreMessage })),
          ],
          patterns: [{ group: [`${SDK}/*`, '@codemirror/*', 'node:*'], message: coreMessage }],
        },
      ],
      // Not covered by no-restricted-imports: import('obsidian').App types,
      // dynamic import() and require(). Core has no use for any of them.
      'no-restricted-syntax': [
        'error',
        { selector: 'TSImportType', message: `Use a static import in src/core/. ${coreMessage}` },
        { selector: 'ImportExpression', message: `No dynamic import() in src/core/. ${coreMessage}` },
        { selector: "CallExpression[callee.name='require']", message: `No require() in src/core/. ${coreMessage}` },
      ],
    },
  },
  {
    files: ['src/adapters/**/*.ts'],
    plugins: { architecture },
    rules: {
      'architecture/folder-boundaries': 'error',
    },
  },
  {
    files: ['src/ui/**/*.ts'],
    plugins: { architecture },
    rules: {
      'architecture/folder-boundaries': 'error',
      '@typescript-eslint/no-restricted-imports': ['error', sdkBan],
    },
  },
  // src/main.ts (composition root) and the flat modules in src/: unrestricted.
);
