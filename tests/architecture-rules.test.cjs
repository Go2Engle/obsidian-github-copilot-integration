// Proves the ADR 0011 dependency rules in eslint.config.mjs fire (and only
// fire) where docs/architecture.md says they must. ESLint runs through its
// Node API with the repo's config on tests/fixtures/architecture/, which
// mirrors src/core, src/adapters/<a>, src/adapters/<b> and src/ui.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ESLint } = require('eslint');

const REPO = path.join(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures/architecture');

// Rule ids that carry the architecture rules. General rules (unused vars and
// so on) also report in the fixtures; they are not what this test checks.
const ARCHITECTURE_RULES = new Set([
  'architecture/folder-boundaries',
  '@typescript-eslint/no-restricted-imports',
  'no-restricted-syntax',
]);

// Every forbidden import, by fixture file, exactly as it appears on its line.
const FORBIDDEN = {
  'src/core/forbidden.ts': [
    "import { Plugin } from 'obsidian';",
    "import { CopilotClient } from '@microsoft/copilot-sdk';",
    "import type { SessionEvent } from '@microsoft/copilot-sdk';",
    "import { patched } from '@microsoft/copilot-sdk/dist/client';",
    "import { EditorState } from '@codemirror/state';",
    "import type { EditorView } from '@codemirror/view';",
    "import { readFile } from 'node:fs';",
    "import { readFileSync } from 'fs';",
    "import { readdir } from 'fs/promises';",
    "import * as path from 'path';",
    "import { spawn } from 'child_process';",
    "import os from 'os';",
    "import { thing } from '../adapters/a/own';",
    "import type { Thing2 } from '../adapters/a/own';",
    "import { all } from '../adapters';",
    "import { view } from '../ui/allowed';",
    "import type { View } from '../ui';",
    "export { Notice } from 'obsidian';",
    "export * from '../ui/allowed';",
    "import fsEquals = require('fs');",
    "type App = import('obsidian').App;",
    "const lazy = import('./other');",
    "const required = require('./other');",
  ],
  'src/adapters/a/forbidden.ts': [
    "import { view } from '../../ui/allowed';",
    "import type { View } from '../../ui/allowed';",
    "import { other } from '../b/thing';",
    "import type { Other } from '../b/thing';",
    "import { all } from '..';",
    "export { other as again } from '../b/thing';",
    "export * from '../../ui';",
    "const lazy = import('../b/thing');",
    "type B = import('../b/thing').Other;",
  ],
  'src/ui/forbidden.ts': [
    "import { CopilotClient } from '@microsoft/copilot-sdk';",
    "import type { SessionEvent } from '@microsoft/copilot-sdk';",
    "import { patched } from '@microsoft/copilot-sdk/dist/client';",
    "import { thing } from '../adapters/a/own';",
    "import type { Thing2 } from '../adapters/a/own';",
    "import { all } from '../adapters';",
    "export * from '../adapters/b/thing';",
    "type T = import('../adapters/a/own').Thing2;",
  ],
};

const ALLOWED = [
  'src/core/allowed.ts',
  'src/core/other.ts',
  'src/adapters/a/allowed.ts',
  'src/adapters/a/own.ts',
  'src/adapters/b/thing.ts',
  'src/ui/allowed.ts',
  'src/main.ts',
];

let results; // relative file path -> { lines, errors: [{ line, ruleId, message }] }

before(async () => {
  const eslint = new ESLint({
    cwd: FIXTURES,
    overrideConfigFile: path.join(REPO, 'eslint.config.mjs'),
  });
  results = {};
  for (const r of await eslint.lintFiles(['src'])) {
    const rel = path.relative(FIXTURES, r.filePath).split(path.sep).join('/');
    results[rel] = {
      lines: fs.readFileSync(r.filePath, 'utf8').split('\n'),
      fatal: r.messages.filter((m) => m.fatal),
      errors: r.messages.filter((m) => m.severity === 2 && ARCHITECTURE_RULES.has(m.ruleId)),
    };
  }
});

test('ESLint lints every fixture file without parse errors', () => {
  const expected = [...Object.keys(FORBIDDEN), ...ALLOWED].sort();
  assert.deepEqual(Object.keys(results).sort(), expected);
  for (const [file, r] of Object.entries(results)) assert.deepEqual(r.fatal, [], file);
});

for (const [file, imports] of Object.entries(FORBIDDEN)) {
  test(`${file}: every forbidden import is reported`, () => {
    const r = results[file];
    // The list above and the fixture must agree line for line.
    assert.deepEqual(r.lines.filter((l) => l.trim() !== ''), imports, 'fixture and test list differ');

    for (const text of imports) {
      const line = r.lines.indexOf(text) + 1;
      const errors = r.errors.filter((e) => e.line === line);
      assert.ok(errors.length > 0, `not reported: ${text}`);
    }
  });

  test(`${file}: no architecture errors on other lines`, () => {
    const r = results[file];
    const expectedLines = new Set(imports.map((text) => r.lines.indexOf(text) + 1));
    const stray = r.errors.filter((e) => !expectedLines.has(e.line));
    assert.deepEqual(stray, []);
  });
}

for (const file of ALLOWED) {
  test(`${file}: allowed imports are not reported`, () => {
    assert.deepEqual(results[file].errors, []);
  });
}

test('core: type-only SDK import, node:fs, bare fs are reported by the package ban', () => {
  const r = results['src/core/forbidden.ts'];
  for (const text of [
    "import type { SessionEvent } from '@microsoft/copilot-sdk';",
    "import { readFile } from 'node:fs';",
    "import { readFileSync } from 'fs';",
  ]) {
    const line = r.lines.indexOf(text) + 1;
    const rules = r.errors.filter((e) => e.line === line).map((e) => e.ruleId);
    assert.ok(rules.includes('@typescript-eslint/no-restricted-imports'), text);
  }
});

test('adapters: an import from another adapter names both folders', () => {
  const r = results['src/adapters/a/forbidden.ts'];
  const line = r.lines.indexOf("import { other } from '../b/thing';") + 1;
  const [error] = r.errors.filter((e) => e.line === line);
  assert.equal(error.ruleId, 'architecture/folder-boundaries');
  assert.match(error.message, /src\/adapters\/a\/ must not import from src\/adapters\/b\//);
});
