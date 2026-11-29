// Writes to the plugin data file (data.json): plugin options and chat history
// share one file and one serialized write path (fix-settings-overwrite).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const mocks = {
  obsidian: {
    Plugin: class {}, PluginSettingTab: class {}, FuzzySuggestModal: class {}, ItemView: class {}, Notice: class {},
  },
  '@microsoft/copilot-sdk': { CopilotClient: class {}, RuntimeConnection: {} },
  './chatSession': { ChatSessionManager: class {} },
  './chatTypes': { VIEW_TYPE_COPILOT_CHAT: 'copilot-chat', DEFAULT_CHAT_SETTINGS: {} },
  './spinnerPlugin': {},
  './requestPositionTracker': {},
  './inlineEditPopup': {},
  './inlineDiffView': {},
  './sessionPolicy': {},
  './turnRunner': {},
  fs: { existsSync: () => false, mkdirSync: () => {} },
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

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A plugin whose loadData/saveData work on an in-memory "file"; loads take a tick, like real I/O. */
function createPlugin(initial) {
  const plugin = Object.create(Plugin.prototype);
  const file = { data: initial === undefined ? null : structuredClone(initial), writes: 0, failNext: null };
  plugin.loadData = async () => {
    await tick();
    return file.data === null ? null : structuredClone(file.data);
  };
  plugin.saveData = async (data) => {
    await tick();
    if (file.failNext) {
      const error = file.failNext;
      file.failNext = null;
      throw error;
    }
    file.data = structuredClone(data);
    file.writes++;
  };
  plugin.settings = { actions: [], defaultModel: 'auto', cliPathOverride: false, cliPath: '' };
  return { plugin, file };
}

const savedChat = { threads: [{ id: 't1', messages: [{ id: 'm1', role: 'user', content: 'hi', timestamp: 1 }], model: 'auto', created: 1, updated: 1 }], currentThreadId: 't1', defaultChatModel: 'auto', autoIncludeContext: true };

test('saving plugin options keeps the saved conversations', async () => {
  const { plugin, file } = createPlugin({ defaultModel: 'auto', chatSettings: savedChat });
  plugin.settings.cliPathOverride = true;
  await plugin.saveSettings();
  assert.equal(file.data.cliPathOverride, true);
  assert.deepEqual(file.data.chatSettings, savedChat);
});

test('saving plugin options on an empty file writes just the options', async () => {
  const { plugin, file } = createPlugin();
  await plugin.saveSettings();
  assert.deepEqual(file.data, plugin.settings);
});

test('saving conversations keeps the plugin options', async () => {
  const { plugin, file } = createPlugin({ defaultModel: 'gpt-x', cliPathOverride: true, cliPath: '/bin/copilot', actions: [] });
  await plugin.saveChatSettings(savedChat);
  assert.equal(file.data.defaultModel, 'gpt-x');
  assert.equal(file.data.cliPath, '/bin/copilot');
  assert.deepEqual(file.data.chatSettings, savedChat);
});

test('the chat view saves through the plugin and keeps the plugin options', async () => {
  const { plugin, file } = createPlugin({ defaultModel: 'gpt-x', actions: [] });
  const chat = Object.create(CopilotChatView.prototype);
  chat.plugin = plugin;
  chat.settings = savedChat;
  await chat.saveSettings();
  assert.equal(file.data.defaultModel, 'gpt-x');
  assert.deepEqual(file.data.chatSettings, savedChat);
});

test('a conversation save and an options save started together are both kept', async () => {
  const { plugin, file } = createPlugin({ defaultModel: 'auto', actions: [] });
  plugin.settings.defaultModel = 'gpt-new';
  const both = Promise.all([plugin.saveChatSettings(savedChat), plugin.saveSettings()]);
  await both;
  assert.equal(file.data.defaultModel, 'gpt-new');
  assert.deepEqual(file.data.chatSettings, savedChat);
  assert.equal(file.writes, 2);

  // The other order as well.
  plugin.settings.defaultModel = 'gpt-newer';
  const newerChat = { ...savedChat, currentThreadId: null };
  await Promise.all([plugin.saveSettings(), plugin.saveChatSettings(newerChat)]);
  assert.equal(file.data.defaultModel, 'gpt-newer');
  assert.deepEqual(file.data.chatSettings, newerChat);
});

test('a failed write rejects its caller and the next write still runs', async () => {
  const { plugin, file } = createPlugin({ defaultModel: 'auto', actions: [] });
  file.failNext = new Error('disk full');
  const failing = plugin.saveChatSettings(savedChat);
  const next = plugin.saveSettings();
  await assert.rejects(failing, /disk full/);
  await next;
  assert.equal(file.data.defaultModel, 'auto');
  assert.equal(file.data.chatSettings, undefined, 'the failed chat save wrote nothing');
  await plugin.saveChatSettings(savedChat);
  assert.deepEqual(file.data.chatSettings, savedChat);
});
