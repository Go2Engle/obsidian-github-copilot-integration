const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadSource(file) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleStub = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(require, moduleStub, moduleStub.exports);
  return moduleStub.exports;
}

const { denyAllTools, getWorkspaceDirectory, TOOL_DENIED_FEEDBACK } = loadSource('sessionPolicy.ts');

test('every tool permission request is rejected with feedback', async () => {
  const requests = [
    { kind: 'shell', fullCommandText: 'ls ~' },
    { kind: 'write', fileName: '/tmp/out.txt' },
    { kind: 'read', path: '/etc/hosts' },
    { kind: 'url', url: 'https://example.com' },
    { kind: 'mcp', toolName: 'anything' },
  ];
  for (const request of requests) {
    const result = await denyAllTools(request, { sessionId: 's1' });
    assert.deepEqual(result, { kind: 'reject', feedback: TOOL_DENIED_FEEDBACK }, request.kind);
  }
  assert.match(TOOL_DENIED_FEEDBACK, /not available/);
});

test('rejection also applies when managed settings are enabled', async () => {
  const result = await denyAllTools({ kind: 'shell' }, { sessionId: 's1', managedSettingsEnabled: true });
  assert.equal(result.kind, 'reject');
});

test('workspace directory on macOS', () => {
  assert.equal(
    getWorkspaceDirectory({ platform: 'darwin', env: {}, homedir: '/Users/alex' }),
    '/Users/alex/Library/Application Support/copilot-agents/workspace',
  );
});

test('workspace directory on Windows uses LOCALAPPDATA', () => {
  assert.equal(
    getWorkspaceDirectory({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\alex\\AppData\\Local' },
      homedir: 'C:\\Users\\alex',
    }),
    'C:\\Users\\alex\\AppData\\Local\\copilot-agents\\workspace',
  );
});

test('workspace directory on Windows without LOCALAPPDATA falls back to the home folder', () => {
  assert.equal(
    getWorkspaceDirectory({ platform: 'win32', env: {}, homedir: 'C:\\Users\\alex' }),
    'C:\\Users\\alex\\AppData\\Local\\copilot-agents\\workspace',
  );
});

test('workspace directory on Linux uses XDG_STATE_HOME', () => {
  assert.equal(
    getWorkspaceDirectory({ platform: 'linux', env: { XDG_STATE_HOME: '/data/state' }, homedir: '/home/alex' }),
    '/data/state/copilot-agents/workspace',
  );
});

test('workspace directory on Linux without XDG_STATE_HOME uses ~/.local/state', () => {
  assert.equal(
    getWorkspaceDirectory({ platform: 'linux', env: {}, homedir: '/home/alex' }),
    '/home/alex/.local/state/copilot-agents/workspace',
  );
});

test('a relative XDG_STATE_HOME is ignored', () => {
  assert.equal(
    getWorkspaceDirectory({ platform: 'linux', env: { XDG_STATE_HOME: 'state' }, homedir: '/home/alex' }),
    '/home/alex/.local/state/copilot-agents/workspace',
  );
});
