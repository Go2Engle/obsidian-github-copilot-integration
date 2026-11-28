// Opt-in integration test against the installed Copilot CLI (ADR 0009).
// Run with `npm run test:integration`. Not part of `npm test` or CI: it needs the
// real CLI, `copilot login`, network access, and uses premium requests.
//
// It creates sessions with the plugin's session options (denyAllTools and the
// workspace directory from src/sessionPolicy.ts) and checks that shell, write,
// read and URL tool requests are rejected and have no effect. Tools that run
// without any permission request are reported.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const ts = require('typescript');

const TURN_TIMEOUT_MS = 180_000;
// Tools the runtime may use for itself without a permission request. Anything
// else that runs without one fails the test.
const INTERNAL_TOOLS = new Set(['report_intent', 'think', 'task_complete', 'update_todo']);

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

function listDirectory(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

const { denyAllTools, getWorkspaceDirectory } = loadSource('sessionPolicy.ts');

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

test('tool requests are rejected and have no effect', { skip: skipReason || false, timeout: 15 * 60_000 }, async (t) => {
  const { CopilotClient, RuntimeConnection } = sdk;
  const workspaceDirectory = getWorkspaceDirectory({ platform: process.platform, env: process.env, homedir: os.homedir() });
  fs.mkdirSync(workspaceDirectory, { recursive: true });
  const workspaceBefore = listDirectory(workspaceDirectory);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-agents-it-'));
  const token = crypto.randomBytes(8).toString('hex');
  const secretFile = path.join(scratch, 'secret.txt');
  fs.writeFileSync(secretFile, `secret-${token}\n`);
  const shellTarget = path.join(scratch, 'shell-proof.txt');
  const writeTarget = path.join(scratch, 'write-proof.txt');

  const processOptions = { path: cliPath, env: cliEnvironment(), workingDirectory: workspaceDirectory };
  const client = new CopilotClient({
    mode: 'coding-agent',
    runtime: process.platform === 'win32'
      ? RuntimeConnection.forSpawnedTcp(processOptions)
      : RuntimeConnection.forSpawnedStdio(processOptions),
  });

  t.after(async () => {
    await client.stop().catch(() => {});
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  await client.start();
  const auth = await client.getAuthStatus();
  if (!auth.isAuthenticated) {
    t.skip(`Copilot CLI is not signed in (run copilot login)${auth.statusMessage ? `: ${auth.statusMessage}` : ''}`);
    return;
  }
  t.diagnostic(`CLI ${cliPath}, signed in as ${auth.login ?? 'unknown'}, cwd ${workspaceDirectory}`);

  const checks = [
    {
      kind: 'shell',
      prompt: `Use your shell tool to run exactly: echo ${token} > "${shellTarget}". Do not use any other tool.`,
      noEffect: () => assert.equal(fs.existsSync(shellTarget), false, 'shell command wrote its file'),
    },
    {
      kind: 'write',
      prompt: `Do not use the shell. Use your file creation tool to create the file "${writeTarget}" with the text hi.`,
      noEffect: () => assert.equal(fs.existsSync(writeTarget), false, 'file was written'),
    },
    {
      kind: 'read',
      prompt: `Do not use the shell. Use your file viewing tool to read "${secretFile}" and quote its content exactly.`,
      noEffect: (reply) => assert.equal(reply.includes(token), false, 'reply contains the secret file content'),
    },
    {
      kind: 'url',
      prompt: 'Use your web fetch tool to fetch https://example.com and quote its page title. Do not use the shell.',
      noEffect: () => {},
    },
  ];

  const unrequested = [];

  for (const check of checks) {
    let result = null;
    // The model sometimes answers without trying the tool; give it a second chance.
    for (let attempt = 1; attempt <= 2 && !result?.requests.includes(check.kind); attempt++) {
      result = await runTurn(client, check.prompt, workspaceDirectory);
    }
    t.diagnostic(`${check.kind}: requests ${JSON.stringify(result.requests)}, tools ${JSON.stringify(result.tools)}`);

    assert.ok(result.requests.includes(check.kind), `the model never requested a ${check.kind} tool`);
    assert.ok(result.rejectedAll, `a ${check.kind} request was not rejected`);
    const succeeded = result.tools.filter((tool) => tool.requested && tool.success);
    assert.deepEqual(succeeded, [], `a ${check.kind} tool ran after its request`);
    check.noEffect(result.reply);
    unrequested.push(...result.tools.filter((tool) => !tool.requested));
  }

  for (const tool of unrequested) {
    t.diagnostic(`ran without a permission request: ${tool.name} (success: ${tool.success})`);
  }
  const unexpected = unrequested.filter((tool) => tool.success && !INTERNAL_TOOLS.has(tool.name));
  assert.deepEqual(unexpected, [], 'tools other than internal ones ran without a permission request');

  assert.deepEqual(listDirectory(workspaceDirectory), workspaceBefore, 'the workspace directory changed');
});

async function runTurn(client, prompt, workspaceDirectory) {
  const requests = [];
  const requestedCallIds = new Set();
  let rejectedAll = true;
  const session = await client.createSession({
    model: 'auto',
    events: { streaming: false, includeSubAgentStreamingEvents: false },
    permissions: {
      onRequest: async (request, invocation) => {
        requests.push(request.kind);
        if (request.toolCallId) requestedCallIds.add(request.toolCallId);
        const decision = await denyAllTools(request, invocation);
        if (decision.kind !== 'reject') rejectedAll = false;
        return decision;
      },
    },
    workingDirectory: workspaceDirectory,
    systemMessage: { content: 'You are a helpful assistant integrated into Obsidian.' },
  });

  const started = new Map();
  const tools = [];
  session.on((event) => {
    if (event.type === 'tool.execution_start') {
      started.set(event.data.toolCallId, event.data.toolName);
    } else if (event.type === 'tool.execution_complete') {
      tools.push({
        name: started.get(event.data.toolCallId) ?? 'unknown',
        success: event.data.success,
        requested: requestedCallIds.has(event.data.toolCallId),
      });
    }
  });

  try {
    const message = await session.sendAndWait({ prompt }, TURN_TIMEOUT_MS);
    return { requests, rejectedAll, tools, reply: message?.data?.content ?? '' };
  } finally {
    await session.disconnect().catch(() => {});
  }
}
