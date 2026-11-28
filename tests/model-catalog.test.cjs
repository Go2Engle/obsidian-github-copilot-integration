const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const notices = [];
class Notice {
  constructor(message) {
    notices.push(message);
  }
}
let nextClient;
let lastClientOptions;
class CopilotClient {
  constructor(options) {
    lastClientOptions = options;
    return nextClient;
  }
}

// Tests never touch the real file system.
const createdDirectories = [];
let mkdirError = null;
const fsStub = {
  existsSync: () => false,
  mkdirSync: (dir, options) => {
    if (mkdirError) throw mkdirError;
    createdDirectories.push({ dir, options });
  },
};

const mocks = {
  obsidian: {
    Plugin: class {}, PluginSettingTab: class {}, FuzzySuggestModal: class {}, ItemView: class {}, Notice,
  },
  '@microsoft/copilot-sdk': {
    CopilotClient,
    RuntimeConnection: {
      forSpawnedStdio: (options) => options,
      forSpawnedTcp: (options) => options,
    },
  },
  './chatSession': {},
  './chatTypes': { VIEW_TYPE_COPILOT_CHAT: 'copilot-chat' },
  './spinnerPlugin': {},
  './requestPositionTracker': {},
  './inlineEditPopup': {},
  './inlineDiffView': {},
  // Turns are covered in turn-runner and chat-turns tests; here a turn just ends.
  './turnRunner': { runTurn: async () => ({ status: 'failed', text: '', error: 'stub turn' }) },
  fs: fsStub,
};
function loadSource(file) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleStub = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    (id) => mocks[id] || require(id),
    moduleStub,
    moduleStub.exports,
  );
  return moduleStub.exports;
}

const sessionPolicy = loadSource('sessionPolicy.ts');
mocks['./sessionPolicy'] = sessionPolicy;
const { CopilotChatView } = loadSource('chatView.ts');
mocks['./chatView'] = { CopilotChatView, VIEW_TYPE_COPILOT_CHAT: 'copilot-chat' };
const Plugin = loadSource('main.ts').default;

function createPlugin() {
  const plugin = Object.create(Plugin.prototype);
  plugin.settings = { cliPathOverride: true, cliPath: '/test/copilot' };
  plugin.copilotClient = null;
  plugin.availableModels = [];
  const chat = Object.create(CopilotChatView.prototype);
  chat.plugin = plugin;
  chat.settings = { currentThreadId: null, threads: [], defaultChatModel: 'auto' };
  chat.modelSelect = {
    options: [],
    value: '',
    empty() { this.options = []; },
    createEl(_tag, option) {
      const element = { value: option.value, text: option.text };
      this.options.push(element);
      return element;
    },
  };
  chat.destroyedSessions = [];
  chat.sessionManager = {
    destroySession: async (threadId) => { chat.destroyedSessions.push(threadId); },
    destroyAllSessions: async () => { chat.destroyedSessions.push('*'); },
  };
  chat.saveCount = 0;
  chat.saveSettings = async () => { chat.saveCount++; };
  plugin.app = { workspace: { getLeavesOfType: () => [{ view: chat }] } };
  return { plugin, chat };
}

test('a failed startup catalog fetch can be retried and updates open chat', async () => {
  notices.length = 0;
  let attempts = 0;
  nextClient = {
    start: async () => {},
    listModels: async () => {
      if (++attempts === 1) throw new Error('network unavailable');
      return [
        { id: 'auto', name: 'Auto' },
        { id: 'disabled', name: 'Disabled', policy: { state: 'disabled' } },
      ];
    },
  };
  const { plugin, chat } = createPlugin();
  await plugin.initializeCopilotClient();
  assert.deepEqual(plugin.availableModels, []);
  assert.ok(notices.some((message) => message.includes('network unavailable')));

  await plugin.fetchModels();
  assert.deepEqual(plugin.availableModels, [{ id: 'auto', name: 'Auto' }]);
  assert.deepEqual(chat.modelSelect.options, [{ value: 'auto', text: 'Auto' }]);
  assert.equal(chat.modelSelect.value, 'auto');
});

test('a response from an old connection cannot replace the current catalog', async () => {
  const { plugin, chat } = createPlugin();
  let resolveModels;
  plugin.copilotClient = {
    listModels: () => new Promise((resolve) => { resolveModels = resolve; }),
  };
  const pending = plugin.fetchModels();
  plugin.copilotClient = {};
  plugin.availableModels = [{ id: 'new', name: 'New' }];
  resolveModels([{ id: 'old', name: 'Old' }]);
  await assert.rejects(pending, /connection changed/);
  assert.deepEqual(plugin.availableModels, [{ id: 'new', name: 'New' }]);
  assert.deepEqual(chat.modelSelect.options, []);
});

test('an empty catalog is reported as an error and does not erase existing models', async () => {
  const { plugin } = createPlugin();
  plugin.copilotClient = { listModels: async () => [] };
  plugin.availableModels = [{ id: 'existing', name: 'Existing' }];
  await assert.rejects(plugin.fetchModels(), /No available models/);
  assert.deepEqual(plugin.availableModels, [{ id: 'existing', name: 'Existing' }]);
});

test('a refreshed catalog without the thread model closes its session and saves the fallback', async () => {
  const { plugin, chat } = createPlugin();
  chat.settings.threads = [{ id: 't1', model: 'gone', messages: [] }];
  chat.settings.currentThreadId = 't1';
  plugin.copilotClient = { listModels: async () => [{ id: 'auto', name: 'Auto' }] };
  await plugin.fetchModels();
  assert.equal(chat.settings.threads[0].model, 'auto');
  assert.deepEqual(chat.destroyedSessions, ['t1']);
  assert.equal(chat.saveCount, 1);
});

test('a refreshed catalog that still has the thread model keeps its session', async () => {
  const { plugin, chat } = createPlugin();
  chat.settings.threads = [{ id: 't1', model: 'auto', messages: [] }];
  chat.settings.currentThreadId = 't1';
  plugin.copilotClient = { listModels: async () => [{ id: 'auto', name: 'Auto' }] };
  await plugin.fetchModels();
  assert.deepEqual(chat.destroyedSessions, []);
  assert.equal(chat.saveCount, 0);
});

test('reconnecting closes chat sessions before stopping the old client', async () => {
  const { plugin, chat } = createPlugin();
  const order = [];
  chat.sessionManager.destroyAllSessions = async () => { order.push('sessions closed'); };
  plugin.copilotClient = { stop: async () => { order.push('client stopped'); } };
  nextClient = { start: async () => {}, listModels: async () => [{ id: 'auto', name: 'Auto' }] };
  await plugin.initializeCopilotClient();
  assert.deepEqual(order, ['sessions closed', 'client stopped']);
  assert.equal(plugin.copilotClient, nextClient);
});

test('the CLI process starts in the plugin-owned working directory', async () => {
  createdDirectories.length = 0;
  mkdirError = null;
  nextClient = { start: async () => {}, listModels: async () => [{ id: 'auto', name: 'Auto' }] };
  const { plugin } = createPlugin();
  await plugin.initializeCopilotClient();
  assert.equal(createdDirectories.length, 1);
  const { dir, options } = createdDirectories[0];
  assert.match(dir, /copilot-agents[\\/]workspace$/);
  assert.deepEqual(options, { recursive: true });
  assert.equal(lastClientOptions.runtime.workingDirectory, dir);
  assert.equal(plugin.workspaceDirectory, dir);
});

test('a working directory that cannot be created stops the start', async () => {
  notices.length = 0;
  mkdirError = new Error('EACCES: permission denied');
  lastClientOptions = undefined;
  nextClient = { start: async () => { throw new Error('must not start'); } };
  const { plugin } = createPlugin();
  try {
    await plugin.initializeCopilotClient();
  } finally {
    mkdirError = null;
  }
  assert.equal(plugin.copilotClient, null);
  assert.equal(plugin.workspaceDirectory, null);
  assert.equal(lastClientOptions, undefined);
  assert.ok(notices.some((message) =>
    message.includes('copilot-agents') && message.includes('EACCES')));
});

test('chat sessions deny tools and run in the plugin-owned working directory', async () => {
  const { ChatSessionManager } = loadSource('chatSession.ts');
  const createdWith = [];
  const plugin = {
    workspaceDirectory: '/state/copilot-agents/workspace',
    copilotClient: {
      createSession: async (config) => {
        createdWith.push(config);
        return { on: () => () => {} };
      },
    },
  };
  const manager = new ChatSessionManager(plugin);
  await manager.getOrCreateSession({ id: 't1', model: 'auto', messages: [] });
  assert.equal(createdWith.length, 1);
  assert.equal(createdWith[0].permissions.onRequest, sessionPolicy.denyAllTools);
  assert.equal(createdWith[0].workingDirectory, '/state/copilot-agents/workspace');
});

test('editor-action sessions deny tools and run in the plugin-owned working directory', async () => {
  const createdWith = [];
  const tracker = mocks['./requestPositionTracker'];
  Object.assign(tracker, {
    trackSelectionRange: () => null,
    getTrackedRange: () => null,
    releaseTrackedRange: () => {},
  });
  const { plugin } = createPlugin();
  plugin.workspaceDirectory = '/state/copilot-agents/workspace';
  plugin.abortControllers = [];
  plugin.settings.defaultModel = 'auto';
  plugin.app.workspace.updateOptions = () => {};
  plugin.copilotClient = {
    createSession: async (config) => {
      createdWith.push(config);
      return { on: () => () => {}, sendAndWait: async () => undefined, disconnect: async () => {} };
    },
  };
  const editor = {
    getSelection: () => 'some text',
    getCursor: () => ({ line: 0, ch: 0 }),
    posToOffset: () => 0,
    replaceRange: () => { throw new Error('nothing should be inserted'); },
    cm: { plugin: () => undefined },
  };
  await plugin.executeAction(editor, { name: 'Generate code', icon: '', system: 'sys', prompt: 'p', replaceSelection: false });
  assert.equal(createdWith.length, 1);
  assert.equal(createdWith[0].permissions.onRequest, sessionPolicy.denyAllTools);
  assert.equal(createdWith[0].workingDirectory, '/state/copilot-agents/workspace');
});
