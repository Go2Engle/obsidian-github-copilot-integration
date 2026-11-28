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
class CopilotClient {
  constructor() {
    return nextClient;
  }
}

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
