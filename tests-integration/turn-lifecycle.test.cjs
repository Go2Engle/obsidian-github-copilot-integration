// Opt-in integration test against the installed Copilot CLI (fix-turn-timeout-and-cancel).
// Run with `npm run test:integration`. Checks the CLI behaviour runTurn relies on:
// a turn ends with session.idle, and session.abort() is confirmed by session.idle.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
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

function findCli() {
  if (process.env.COPILOT_CLI_PATH) {
    return fs.existsSync(process.env.COPILOT_CLI_PATH) ? process.env.COPILOT_CLI_PATH : null;
  }
  for (const candidate of ['/opt/homebrew/bin/copilot', '/usr/local/bin/copilot']) {
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    const found = execFileSync(process.platform === 'win32' ? 'where' : 'which', ['copilot'], { encoding: 'utf8' })
      .trim().split(/\r?\n/)[0];
    return found && fs.existsSync(found) ? found : null;
  } catch {
    return null;
  }
}

// Mirrors the plugin's restricted CLI environment on macOS/Linux (src/main.ts).
function cliEnvironment() {
  if (process.platform === 'win32') return { ...process.env };
  return { PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin' };
}

const { denyAllTools, getWorkspaceDirectory } = loadSource('sessionPolicy.ts');
const { runTurn } = loadSource('turnRunner.ts');

let sdk;
try {
  sdk = require('@microsoft/copilot-sdk');
} catch {
  sdk = null;
}
const cliPath = findCli();
const skipReason = !sdk
  ? '@microsoft/copilot-sdk is not installed (run npm install)'
  : !cliPath
    ? 'Copilot CLI not found (install it or set COPILOT_CLI_PATH)'
    : null;

test('turns end with session.idle, and abort is confirmed', { skip: skipReason || false, timeout: 10 * 60_000 }, async (t) => {
  const { CopilotClient, RuntimeConnection } = sdk;
  const workspaceDirectory = getWorkspaceDirectory({ platform: process.platform, env: process.env, homedir: os.homedir() });
  fs.mkdirSync(workspaceDirectory, { recursive: true });
  const processOptions = { path: cliPath, env: cliEnvironment(), workingDirectory: workspaceDirectory };
  const client = new CopilotClient({
    mode: 'coding-agent',
    runtime: process.platform === 'win32'
      ? RuntimeConnection.forSpawnedTcp(processOptions)
      : RuntimeConnection.forSpawnedStdio(processOptions),
  });
  t.after(() => client.stop().catch(() => {}));

  await client.start();
  const auth = await client.getAuthStatus();
  if (!auth.isAuthenticated) {
    t.skip(`Copilot CLI is not signed in (run copilot login)${auth.statusMessage ? `: ${auth.statusMessage}` : ''}`);
    return;
  }

  const newSession = () => client.createSession({
    model: 'auto',
    events: { streaming: true, includeSubAgentStreamingEvents: false },
    permissions: { onRequest: denyAllTools },
    workingDirectory: workspaceDirectory,
  });

  await t.test('a short turn completes on session.idle', async () => {
    const session = await newSession();
    try {
      const started = Date.now();
      const result = await runTurn(session, 'Reply with the single word: pong');
      t.diagnostic(`completed in ${Date.now() - started} ms: ${JSON.stringify(result)}`);
      assert.equal(result.status, 'completed');
      assert.match(result.text, /pong/i);
    } finally {
      await session.disconnect().catch(() => {});
    }
  });

  await t.test('abort mid-reply is confirmed by session.idle within 10 s', async () => {
    const session = await newSession();
    try {
      const controller = new AbortController();
      let deltas = 0;
      let abortedAt = 0;
      const turn = runTurn(session, 'Write a 3000-word essay about the history of the printing press.', {
        signal: controller.signal,
        onDelta: () => {
          // Cancel once the reply is visibly streaming.
          if (++deltas === 20) {
            abortedAt = Date.now();
            controller.abort();
          }
        },
      });
      const result = await turn;
      const confirmMs = abortedAt ? Date.now() - abortedAt : null;
      t.diagnostic(`deltas ${deltas}, status ${result.status}, confirmed ${result.cancelConfirmed}, confirm time ${confirmMs} ms, text ${result.text.length} chars`);
      assert.ok(abortedAt, 'the reply never streamed 20 chunks');
      assert.equal(result.status, 'cancelled');
      assert.equal(result.cancelConfirmed, true, 'the CLI did not report session.idle within 10 s of abort()');

      // The session stays usable after a confirmed cancel.
      const next = await runTurn(session, 'Reply with the single word: pong');
      assert.equal(next.status, 'completed');
      assert.match(next.text, /pong/i);
      assert.ok(!/printing press/i.test(next.text), 'output of the cancelled turn leaked into the next one');
    } finally {
      await session.disconnect().catch(() => {});
    }
  });
});
