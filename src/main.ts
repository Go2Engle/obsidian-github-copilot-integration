import { App, Editor, MarkdownView, Menu, Plugin, PluginManifest, PluginSettingTab, Setting, Notice, FuzzySuggestModal, TextComponent, type EventRef } from 'obsidian';
import { CopilotClient, CopilotSession, RuntimeConnection, type CopilotClientOptions } from '@microsoft/copilot-sdk';
import type { EditorView } from '@codemirror/view';
import { exec } from 'child_process';
import { promisify } from 'util';
import { existsSync, mkdirSync } from 'fs';
import { homedir } from 'os';
import { spinnerPlugin, SpinnerPlugin } from './spinnerPlugin';
import { denyAllTools, getWorkspaceDirectory } from './sessionPolicy';
import { runTurn, type TurnResult } from './turnRunner';
import {
  requestPositionTracker,
  trackSelectionRange,
  getTrackedRange,
  releaseTrackedRange,
} from './requestPositionTracker';
import { CopilotChatView, VIEW_TYPE_COPILOT_CHAT } from './chatView';
import type { CopilotChatSettings } from './chatTypes';
import { InlineEditPopup, InlineEditMode } from './inlineEditPopup';
import { inlineDiffField, showInlineDiff } from './inlineDiffView';

const execAsync = promisify(exec);

// ── Utilities ──────────────────────────────────────────────────────────────────

interface EditorWithCm extends Editor {
  cm?: EditorView;
}

type WorkspaceWithEditorMenu = {
  on(
    name: 'editor-menu',
    callback: (menu: Menu, editor: Editor, view: MarkdownView) => void,
  ): EventRef;
};

async function disconnectSession(session: CopilotSession): Promise<void> {
  await session.disconnect();
}

async function getCopilotCliPath(): Promise<string | null> {
  const isWindows = process.platform === 'win32';

  // Platform-specific paths to check
  const knownPaths = isWindows
    ? [
        // npm global install (most common on Windows)
        process.env.APPDATA ? `${process.env.APPDATA}\\npm\\copilot.cmd` : '',
        process.env.APPDATA ? `${process.env.APPDATA}\\npm\\copilot` : '',
        // winget install
        process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Microsoft\\WinGet\\Links\\copilot.cmd` : '',
        process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Microsoft\\WinGet\\Links\\copilot` : '',
        // scoop install
        process.env.USERPROFILE ? `${process.env.USERPROFILE}\\scoop\\shims\\copilot.cmd` : '',
        process.env.USERPROFILE ? `${process.env.USERPROFILE}\\scoop\\shims\\copilot.exe` : '',
      ].filter(Boolean)
    : [
        '/opt/homebrew/bin/copilot',
        '/usr/local/bin/copilot',
      ];

  // Check known paths first
  for (const path of knownPaths) {
    if (existsSync(path)) {
      console.log('Found Copilot CLI at:', path);
      return path;
    }
  }

  // On Windows, use PowerShell to read User+Machine PATH from the registry — Obsidian's process
  // inherits a restricted PATH that may not include user-installed tools even when the terminal can find them.
  if (isWindows) {
    try {
      const psCmd = [
        '$u=[System.Environment]::GetEnvironmentVariable("Path","User")',
        '$m=[System.Environment]::GetEnvironmentVariable("Path","Machine")',
        '$env:PATH="$u;$m"',
        '(Get-Command copilot -ErrorAction SilentlyContinue).Source',
      ].join(';');
      const { stdout: psOut } = await execAsync(
        `powershell -NoProfile -NonInteractive -Command "${psCmd}"`,
        { timeout: 8000 }
      );
      const psPath = psOut.trim().split(/\r?\n/)[0];
      if (psPath && existsSync(psPath)) {
        console.log('Found Copilot CLI via PowerShell:', psPath);
        return psPath;
      }
    } catch {
      console.error('PowerShell Copilot CLI lookup failed');
    }
  }

  // Final fallback: PATH lookup with inherited process env
  const pathCommand = isWindows ? 'where copilot' : 'which copilot';
  try {
    const { stdout } = await execAsync(pathCommand, { env: { ...process.env } });
    const path = stdout.trim().split(/\r?\n/)[0];
    if (path && existsSync(path)) {
      console.log('Found Copilot CLI via PATH:', path);
      return path;
    }
  } catch {
    console.error('Copilot CLI not found in PATH');
  }

  return null;
}

function getCopilotCliEnvironment(): Record<string, string> {
  if (process.platform === 'win32') {
    const npmGlobal = process.env.APPDATA ? `${process.env.APPDATA}\\npm` : '';
    const parentPath = process.env.PATH || process.env.Path || '';
    const systemPath = 'C:\\Windows\\System32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0';
    const pathParts = [npmGlobal, parentPath, systemPath].filter(Boolean);
    return {
      Path: pathParts.join(';'),
      SystemRoot: 'C:\\Windows',
      ComSpec: 'C:\\Windows\\System32\\cmd.exe',
      ...(process.env.APPDATA ? { APPDATA: process.env.APPDATA } : {}),
      ...(process.env.LOCALAPPDATA ? { LOCALAPPDATA: process.env.LOCALAPPDATA } : {}),
    };
  }

  return {
    PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
  };
}

// ── Interfaces ─────────────────────────────────────────────────────────────────

interface CopilotAction {
  name: string;
  icon: string;
  system: string;
  prompt: string;
  replaceSelection?: boolean; // If true, replaces selection; if false, appends after
  model?: string; // Optional per-action model override; empty means use default
}

interface CopilotPluginSettings {
  actions: CopilotAction[];
  defaultModel: string;
  cliPathOverride: boolean;
  cliPath: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCopilotAction(value: unknown): value is CopilotAction {
  if (!isRecord(value)) return false;

  return (
    typeof value.name === 'string' &&
    typeof value.icon === 'string' &&
    typeof value.system === 'string' &&
    typeof value.prompt === 'string' &&
    (value.replaceSelection === undefined || typeof value.replaceSelection === 'boolean') &&
    (value.model === undefined || typeof value.model === 'string')
  );
}

function parseSettings(data: unknown): CopilotPluginSettings {
  const settings: CopilotPluginSettings = {
    actions: [...DEFAULT_ACTIONS],
    defaultModel: DEFAULT_SETTINGS.defaultModel,
    cliPathOverride: false,
    cliPath: '',
  };

  if (!isRecord(data)) return settings;

  if (Array.isArray(data.actions)) {
    settings.actions = data.actions.filter(isCopilotAction);
  }

  if (typeof data.defaultModel === 'string' && data.defaultModel) {
    settings.defaultModel = data.defaultModel;
  }

  if (typeof data.cliPathOverride === 'boolean') {
    settings.cliPathOverride = data.cliPathOverride;
  }

  if (typeof data.cliPath === 'string') {
    settings.cliPath = data.cliPath;
  }

  return settings;
}

// ── Default actions ────────────────────────────────────────────────────────────

const DEFAULT_ACTIONS: CopilotAction[] = [
  {
    name: 'General help',
    icon: '🪄',
    system: 'You are an assistant helping a user write more content in a document based on a prompt. Output in Markdown.',
    prompt: 'Act as a professional editor with many years of experience as a writer. Carefully finalize the following text, and improve it for readability and flow.',
    replaceSelection: true,
  },
  {
    name: 'Continue writing',
    icon: '✍️',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Continue writing the following text naturally, maintaining the same tone and style.',
    replaceSelection: false,
  },
  {
    name: 'Summarize',
    icon: '🍭',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Make a concise summary of the key points of the following text.',
    replaceSelection: false,
  },
  {
    name: 'Fix spelling and grammar',
    icon: '📖',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Proofread the below for spelling and grammar. Return only the corrected text.',
    replaceSelection: true,
  },
  {
    name: 'Find action items',
    icon: '✅',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Act as an assistant helping find action items inside a document. An action item is an extracted task or to-do found in the text. Format each item as a Markdown checkbox: - [ ] item text',
    replaceSelection: false,
  },
  {
    name: 'Rewrite selection',
    icon: '🔄',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Rewrite the following text to improve clarity, grammar, and style. Return only the rewritten text.',
    replaceSelection: true,
  },
  {
    name: 'Generate code',
    icon: '💻',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'Based on the following text, generate code that accomplishes what is described. Wrap all code output in a fenced Markdown code block with the appropriate language identifier. Only output the code block, no additional explanation.',
    replaceSelection: false,
  },
  {
    name: 'Plan',
    icon: '🧠',
    system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
    prompt: 'You are a top-tier DevOps engineer about to embark on a new project. Based on the provided information given to you, generate a highly detailed spec on how to accomplish this project.',
    replaceSelection: false,
  },
];

const DEFAULT_SETTINGS: CopilotPluginSettings = {
  actions: DEFAULT_ACTIONS,
  defaultModel: 'auto',
  cliPathOverride: false,
  cliPath: '',
};

// ── Action Palette Modal ───────────────────────────────────────────────────────

class CopilotActionModal extends FuzzySuggestModal<CopilotAction> {
  private actions: CopilotAction[];
  private onChooseAction: (action: CopilotAction) => void;

  constructor(app: App, actions: CopilotAction[], onChoose: (action: CopilotAction) => void) {
    super(app);
    this.actions = actions;
    this.onChooseAction = onChoose;
    this.setPlaceholder('Choose an action...');
  }

  getItems(): CopilotAction[] {
    return this.actions;
  }

  getItemText(action: CopilotAction): string {
    return action.icon + ' ' + action.name;
  }

  onChooseItem(action: CopilotAction): void {
    this.onChooseAction(action);
  }
}

// ── Main Plugin ────────────────────────────────────────────────────────────────

export default class CopilotPlugin extends Plugin {
  settings!: CopilotPluginSettings;
  copilotClient: CopilotClient | null = null;
  /** Working directory the current client was started with (ADR 0009). */
  workspaceDirectory: string | null = null;
  availableModels: { id: string; name: string }[] = [];
  private abortControllers: AbortController[] = [];
  private escapeHandler: (event: KeyboardEvent) => void;
  private activeInlineEditPopup: InlineEditPopup | null = null;
  private pendingDiffReview = false;
  /** Tail of the queue of writes to the plugin data file (see updateData). */
  private dataWrite: Promise<void> | null = null;

  constructor(app: App, manifest: PluginManifest) {
    super(app, manifest);
    this.escapeHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (this.pendingDiffReview) return;
        this.abortControllers.forEach((ac) => ac.abort());
        this.abortControllers = [];
      }
    };
  }

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new CopilotSettingTab(this.app, this));

    // Register CM6 editor extensions for decoration-based streaming
    this.registerEditorExtension(spinnerPlugin);
    this.registerEditorExtension(requestPositionTracker);
    this.registerEditorExtension(inlineDiffField);

    // Register chat view
    this.registerView(
      VIEW_TYPE_COPILOT_CHAT,
      (leaf) => new CopilotChatView(leaf, this)
    );

    // Add ribbon icon for chat
    this.addRibbonIcon('message-square', 'Open Copilot Chat', () => {
      void this.activateChatView();
    });

    // Listen for Escape to abort streaming
    this.registerDomEvent(activeDocument, 'keydown', this.escapeHandler);

    // Initialize Copilot SDK client (but don't fail plugin load if this fails)
    await this.initializeCopilotClient();

    // Chat commands
    this.addCommand({
      id: 'open-copilot-chat',
      name: 'Open chat',
      callback: () => {
        void this.activateChatView();
      },
    });

    this.addCommand({
      id: 'toggle-copilot-chat',
      name: 'Toggle chat',
      callback: () => {
        void this.toggleChatView();
      },
    });

    // Action Palette
    this.addCommand({
      id: 'copilot-action-palette',
      name: 'Action palette',
      editorCallback: (editor: Editor) => {
        new CopilotActionModal(this.app, this.settings.actions, (action) => {
          void this.executeAction(editor, action);
        }).open();
      },
    });

    // Inline edit command
    this.addCommand({
      id: 'copilot-inline-edit',
      name: 'Inline edit',
      editorCallback: (editor: Editor) => {
        this.showInlineEditPopup(editor);
      },
    });

    // Right-click context menu: send selection to chat
    this.registerEvent(
      (this.app.workspace as unknown as WorkspaceWithEditorMenu).on('editor-menu', (menu, editor, view) => {
        const selection = editor.getSelection();
        if (selection) {
          menu.addItem((item) => {
            item
              .setTitle('Send to Copilot Chat')
              .setIcon('message-square')
              .onClick(() => {
                void this.sendSelectionToChat(selection, view);
              });
          });
        }
      })
    );

    // Register individual action commands
    this.registerActionCommands();
  }

  async initializeCopilotClient(): Promise<void> {
    // Stop and discard any existing client before (re-)connecting
    if (this.copilotClient) {
      // Chat sessions are bound to the old client; close them while it is still running.
      await Promise.all(this.getChatViews().map((view) => view.resetSessions()));
      try { await this.copilotClient.stop(); } catch { /* ignore */ }
      this.copilotClient = null;
    }
    this.workspaceDirectory = null;
    this.availableModels = [];
    this.updateChatModelSelectors();

    try {
      console.log('Attempting to locate GitHub Copilot CLI...');

      const cliPath = this.settings.cliPathOverride && this.settings.cliPath.trim()
        ? this.settings.cliPath.trim()
        : await getCopilotCliPath();

      if (!cliPath) {
        const message = 'GitHub Copilot CLI not found. Please install it using winget, npm, or your package manager.';
        console.error(message);
        new Notice(message, 8000);
        return;
      }

      // The CLI and its sessions run in an empty, plugin-owned directory outside
      // the vault, never in Obsidian's own working directory (ADR 0009).
      const workspaceDirectory = getWorkspaceDirectory({
        platform: process.platform,
        env: process.env,
        homedir: homedir(),
      });
      try {
        mkdirSync(workspaceDirectory, { recursive: true });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const message = `Copilot could not create its working directory ${workspaceDirectory}: ${reason}`;
        console.error(message);
        new Notice(message, 8000);
        return;
      }

      console.log('Initializing Copilot SDK client with path:', cliPath);

      // Always pass an explicit path: without one the SDK would download and
      // run its own bundled runtime instead of the detected CLI.
      const isWindows = process.platform === 'win32';
      if (isWindows) {
        console.log('Windows detected - using TCP mode');
      } else {
        console.log('Unix/macOS detected - using stdio mode');
      }

      // Spawned connections keep the runtime in a separate CLI process. The SDK's
      // default (in-process native runtime) is deliberately not used.
      const processOptions = {
        path: cliPath,
        env: getCopilotCliEnvironment(),
        workingDirectory: workspaceDirectory,
      };
      const clientOptions: CopilotClientOptions = {
        mode: 'coding-agent',
        runtime: isWindows
          ? RuntimeConnection.forSpawnedTcp(processOptions)
          : RuntimeConnection.forSpawnedStdio(processOptions),
      };

      this.copilotClient = new CopilotClient(clientOptions);
      this.workspaceDirectory = workspaceDirectory;

      console.log('Starting Copilot client...');
      await this.copilotClient.start();
      console.log('Copilot client started successfully');
    } catch (error) {
      console.error('Failed to initialize Copilot SDK client:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      new Notice(`Copilot failed to initialize: ${errorMessage}`, 8000);
      return;
    }

    try {
      await this.fetchModels();
      new Notice('GitHub Copilot initialized successfully');
    } catch (error) {
      console.error('Failed to fetch available models:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      new Notice(`Copilot could not load models: ${errorMessage}. Retry in plugin settings.`, 8000);
    }
  }

  async fetchModels(): Promise<void> {
    const client = this.copilotClient;
    if (!client) {
      throw new Error('Copilot client is not connected');
    }
    const models = await client.listModels();
    if (client !== this.copilotClient) {
      throw new Error('Copilot connection changed while loading models');
    }
    const availableModels = models
      .filter((model) => !model.policy || model.policy.state !== 'disabled')
      .map((model) => ({ id: model.id, name: model.name }));
    if (availableModels.length === 0) {
      throw new Error('No available models were returned');
    }
    this.availableModels = availableModels;
    console.log('Successfully fetched models:', this.availableModels.length);
    this.updateChatModelSelectors();
  }

  private getChatViews(): CopilotChatView[] {
    return this.app.workspace
      .getLeavesOfType(VIEW_TYPE_COPILOT_CHAT)
      .map((leaf) => leaf.view)
      .filter((view): view is CopilotChatView => view instanceof CopilotChatView);
  }

  private updateChatModelSelectors(): void {
    for (const view of this.getChatViews()) {
      view.populateModelSelect();
    }
  }

  onunload() {
    // Abort any in-flight requests
    this.abortControllers.forEach((ac) => ac.abort());
    this.abortControllers = [];

    // Clean up Copilot SDK client
    if (this.copilotClient) {
      void this.copilotClient.stop().catch((error: unknown) => {
        console.error('Error stopping Copilot SDK client:', error);
      });
    }
  }

  async activateChatView() {
    const { workspace } = this.app;

    let leaf = workspace.getLeavesOfType(VIEW_TYPE_COPILOT_CHAT)[0];

    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false);
      if (rightLeaf) {
        await rightLeaf.setViewState({
          type: VIEW_TYPE_COPILOT_CHAT,
          active: true,
        });
        leaf = workspace.getLeavesOfType(VIEW_TYPE_COPILOT_CHAT)[0];
      }
    }

    if (leaf) {
      workspace.setActiveLeaf(leaf, { focus: true });
    }
  }

  async toggleChatView() {
    const { workspace } = this.app;
    const leaves = workspace.getLeavesOfType(VIEW_TYPE_COPILOT_CHAT);

    if (leaves.length > 0) {
      // Close all chat views
      leaves.forEach((leaf) => leaf.detach());
    } else {
      // Open chat view
      await this.activateChatView();
    }
  }

  private showInlineEditPopup(editor: Editor): void {
    // Dismiss any existing popup
    if (this.activeInlineEditPopup) {
      this.activeInlineEditPopup.dismiss();
      this.activeInlineEditPopup = null;
    }

    const editorView = (editor as EditorWithCm).cm;
    if (!editorView) {
      new Notice('Unable to open inline edit for this editor.');
      return;
    }
    const cursorFrom = editor.posToOffset(editor.getCursor('from'));
    const cursorTo = editor.posToOffset(editor.getCursor('to'));

    const popup = new InlineEditPopup(
      editorView,
      cursorFrom,
      cursorTo,
      this.availableModels,
      this.settings.defaultModel,
      (instruction: string, mode: InlineEditMode, model: string) => {
        popup.dismiss();
        this.activeInlineEditPopup = null;

        const action: CopilotAction = {
          name: 'Inline edit',
          icon: '✏️',
          system: [
            'You are an AI assistant editing text inline. You output RAW CONTENT ONLY.',
            'When outputting code, always wrap it in a fenced Markdown code block with the correct language identifier (e.g. ```python).',
            'NEVER include introductory text, explanations, preamble, or commentary like "Here is..." or "Sure, here\'s...". Output ONLY the raw content that will be inserted directly into the document.',
          ].join('\n'),
          prompt: instruction,
          replaceSelection: mode === 'replace',
          model: model,
        };
        void this.executeAction(editor, action);
      },
      () => {
        popup.dismiss();
        this.activeInlineEditPopup = null;
      },
    );

    this.activeInlineEditPopup = popup;
    popup.show();
  }

  private async sendSelectionToChat(selection: string, view: MarkdownView): Promise<void> {
    await this.activateChatView();

    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_COPILOT_CHAT);
    if (leaves.length === 0) return;

    const chatView = leaves[0].view as CopilotChatView;
    const fileName = view.file?.basename || 'unknown';
    chatView.setContextAndFocus(selection, fileName);
  }

  private registerActionCommands() {
    for (const action of this.settings.actions) {
      const id = 'copilot-' + action.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      this.addCommand({
        id,
        name: action.icon + ' ' + action.name,
        editorCallback: (editor: Editor) => this.executeAction(editor, action),
      });
    }
  }

  async executeAction(editor: Editor, action: CopilotAction) {
    if (!this.copilotClient) {
      new Notice('Copilot SDK client not initialized. Please reload the plugin.');
      return;
    }

    const selection = editor.getSelection();

    // Access the CM6 EditorView
    const editorView = (editor as EditorWithCm).cm;
    if (!editorView) {
      new Notice('Unable to access the editor view.');
      return;
    }

    // Track cursor positions
    const cursorPositionFrom = editor.getCursor('from');
    const cursorPositionTo = editor.getCursor('to');
    const cursorOffsetFrom = editor.posToOffset(cursorPositionFrom);
    const cursorOffsetTo = editor.posToOffset(cursorPositionTo);

    // Set up abort controller
    const abortController = new AbortController();
    this.abortControllers.push(abortController);

    // Track the selection range through document changes
    let selectionTrackerId = trackSelectionRange(
      editorView,
      cursorOffsetFrom,
      cursorOffsetTo,
    );
    const releaseTracker = () => {
      if (selectionTrackerId) {
        releaseTrackedRange(editorView, selectionTrackerId);
        selectionTrackerId = null;
      }
    };
    abortController.signal.addEventListener('abort', releaseTracker);

    // Show spinner decoration at cursor position
    const spinner = editorView.plugin(spinnerPlugin) as SpinnerPlugin | undefined;
    const hideSpinner = spinner?.show(cursorOffsetTo);
    this.app.workspace.updateOptions();

    abortController.signal.addEventListener('abort', () => {
      hideSpinner?.();
      this.app.workspace.updateOptions();
    });

    // Set up the onUpdate callback for streaming text into the decoration
    const onUpdate = (updatedString: string) => {
      if (!spinner) return;
      spinner.processText(
        updatedString,
        (text: string) => this.processText(text, selection || ''),
        cursorOffsetTo,
      );
      this.app.workspace.updateOptions();
    };

    let session: CopilotSession | null = null;
    let result: TurnResult | null = null;

    try {
      // Create a new session with streaming enabled
      session = await this.copilotClient.createSession({
        model: action.model || this.settings.defaultModel,
        events: {
          streaming: true,
          includeSubAgentStreamingEvents: false,
        },
        // No tool runs until the approval dialog exists (ADR 0009).
        permissions: {
          onRequest: denyAllTools,
        },
        workingDirectory: this.workspaceDirectory ?? undefined,
        systemMessage: {
          content: action.system,
        },
      });

      // Stream into the decoration (not the document). Escape aborts the
      // controller, which cancels the turn on the CLI.
      let streamedText = '';
      result = await runTurn(session, action.prompt + (selection ? '\n\n' + selection : ''), {
        signal: abortController.signal,
        onDelta: (delta) => {
          streamedText += delta;
          onUpdate(streamedText);
        },
      });

      if (result.status === 'failed' || result.status === 'inactive') {
        console.error('Copilot SDK error:', result.error);
        new Notice('Copilot error: ' + (result.error ?? 'Unknown error'));
      }

    } catch (error: unknown) {
      if (!abortController.signal.aborted) {
        console.error('Copilot SDK error:', error);
        const message = error instanceof Error ? error.message : 'Unknown error';
        new Notice('Copilot error: ' + message);
      }
    } finally {
      // Remove spinner decoration
      hideSpinner?.();
      this.app.workspace.updateOptions();

      // Clean up the session in the background: after a cancel the CLI did
      // not confirm, disconnecting may not return.
      if (session) {
        disconnectSession(session).catch((error: unknown) => {
          console.error('Error disconnecting session:', error);
        });
      }

      // Remove this abort controller from the list
      this.abortControllers = this.abortControllers.filter((ac) => ac !== abortController);

      // Insert only a completed reply; a failed, timed-out or cancelled turn
      // changes nothing in the note.
      if (result?.status === 'completed') {
        const finalText = result.text.trim();
        if (finalText) {
          const trackedRange = selectionTrackerId
            ? getTrackedRange(editorView, selectionTrackerId)
            : null;
          const mappedRange = trackedRange || {
            from: cursorOffsetFrom,
            to: cursorOffsetTo,
            insertAfter: cursorOffsetTo,
          };

          if (action.replaceSelection && selection) {
            // Show diff review and wait for user decision
            this.pendingDiffReview = true;
            const decision = await showInlineDiff(
              editorView,
              mappedRange.from,
              mappedRange.to,
              finalText,
            );
            this.pendingDiffReview = false;

            if (decision === 'keep') {
              const fromPos = editor.offsetToPos(mappedRange.from);
              const toPos = editor.offsetToPos(mappedRange.to);
              editor.replaceRange(finalText, fromPos, toPos);
              new Notice(action.icon + ' ' + action.name + ' - done!');
            } else {
              new Notice(action.icon + ' ' + action.name + ' - undone');
            }
          } else {
            // Insert after selection
            const insertOffset = mappedRange.insertAfter;
            const insertPos = editor.offsetToPos(insertOffset);
            const isLastLine = editor.lastLine() === insertPos.line;
            const text = this.processText(finalText, selection || '');
            editor.replaceRange(isLastLine ? '\n' + text : text, {
              ch: 0,
              line: insertPos.line + 1,
            });
            new Notice(action.icon + ' ' + action.name + ' - done!');
          }
        }
      }

      releaseTracker();
    }
  }

  private processText(text: string, selectedText: string): string {
    if (!text.trim()) return '';
    const cleanText = text.trim();
    return ['\n', cleanText.replace(selectedText, '').trim(), '\n'].join('');
  }

  async loadSettings() {
    this.settings = parseSettings(await this.loadData());

    // Merge in any new built-in actions that don't exist in saved settings
    const savedNames = new Set(this.settings.actions.map((a) => a.name));
    for (const defaultAction of DEFAULT_ACTIONS) {
      if (!savedNames.has(defaultAction.name)) {
        this.settings.actions.push(defaultAction);
      }
    }
  }

  /** Saves the plugin options; other parts of the data file (chat history) are kept. */
  async saveSettings() {
    await this.updateData((data) => ({ ...data, ...this.settings }));
  }

  /** Saves the chat history under `chatSettings`; the plugin options are kept. */
  async saveChatSettings(chatSettings: CopilotChatSettings) {
    await this.updateData((data) => ({ ...data, chatSettings }));
  }

  /**
   * The only write path to the plugin data file. Writes run one after another;
   * each reads the current file and applies its change on top, so no save
   * drops what another one wrote. A failed write rejects for its caller only.
   */
  updateData(apply: (data: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
    const write = (this.dataWrite ?? Promise.resolve()).then(async () => {
      const loaded: unknown = await this.loadData();
      await this.saveData(apply(isRecord(loaded) ? loaded : {}));
    });
    this.dataWrite = write.catch(() => { /* the caller gets the error; later writes still run */ });
    return write;
  }
}

// ── Settings Tab ───────────────────────────────────────────────────────────────

class CopilotSettingTab extends PluginSettingTab {
  plugin: CopilotPlugin;

  constructor(app: App, plugin: CopilotPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private async fetchModels(): Promise<boolean> {
    try {
      await this.plugin.fetchModels();
      return true;
    } catch (e) {
      console.error('Failed to fetch available models:', e);
      const message = e instanceof Error ? e.message : 'Unknown error';
      new Notice(`Copilot could not load models: ${message}`, 8000);
      return false;
    }
  }

  private addModelDropdown(
    setting: Setting,
    currentValue: string,
    includeDefault: boolean,
    onChange: (value: string) => Promise<void>,
  ): void {
    setting.addDropdown((dropdown) => {
      if (includeDefault) {
        dropdown.addOption('', 'Use default model');
      }
      for (const model of this.plugin.availableModels) {
        dropdown.addOption(model.id, model.name);
      }
      // Preserve current value even if not in the fetched list
      if (currentValue && !this.plugin.availableModels.some((m) => m.id === currentValue)) {
        dropdown.addOption(currentValue, currentValue);
      }
      dropdown.setValue(currentValue);
      dropdown.onChange(onChange);
    });
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // Fetch models asynchronously, then re-render to populate dropdowns
    if (this.plugin.availableModels.length === 0 && this.plugin.copilotClient) {
      void this.fetchModels().then((success) => {
        if (success && this.plugin.availableModels.length > 0) this.display();
      });
    }

    // ── CLI path override ───────────────────────────────────────────────────────

    new Setting(containerEl)
      .setName('Copilot CLI path')
      .setHeading();

    new Setting(containerEl)
      .setName('Use custom CLI path')
      .setDesc(
        'Enable this if the plugin cannot locate Copilot automatically. ' +
        'This is common on Windows when Copilot is installed via a Node.js version manager (Nodist, nvm-windows) ' +
        'or in a non-standard location. When enabled, the path below is used instead of automatic detection.'
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.cliPathOverride).onChange(async (value) => {
          this.plugin.settings.cliPathOverride = value;
          await this.plugin.saveSettings();
          pathSetting.settingEl.style.display = value ? '' : 'none';
          reconnectSetting.settingEl.style.display = value ? '' : 'none';
        })
      );

    let pathInput: TextComponent;
    const pathSetting = new Setting(containerEl)
      .setName('Path to Copilot executable')
      .setDesc(
        'Full path to the Copilot CLI file — for example: ' +
        'C:\\Users\\you\\AppData\\Roaming\\npm\\copilot.cmd  or  ' +
        'C:\\Program Files (x86)\\Nodist\\bin\\copilot.cmd\n' +
        'Tip: copy the path shown in the error message and paste it here, then try .cmd or .exe variants in the same folder.'
      )
      .addText((text) => {
        pathInput = text;
        text
          .setPlaceholder('e.g. C:\\Users\\you\\AppData\\Roaming\\npm\\copilot.cmd')
          .setValue(this.plugin.settings.cliPath)
          .onChange(async (value) => {
            this.plugin.settings.cliPath = value;
            await this.plugin.saveSettings();
          });
        text.inputEl.style.width = '100%';
      })
      .addButton((btn) =>
        btn.setButtonText('Browse').onClick(() => {
          const input = document.createElement('input');
          input.type = 'file';
          if (process.platform === 'win32') {
            input.accept = '.exe,.cmd,.bat,.js';
          }
          input.style.display = 'none';
          document.body.appendChild(input);
          input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (file) {
              // electron exposes the real filesystem path on the File object
              const filePath = (file as File & { path?: string }).path;
              if (filePath) {
                pathInput.setValue(filePath);
                this.plugin.settings.cliPath = filePath;
                await this.plugin.saveSettings();
              }
            }
            document.body.removeChild(input);
          });
          input.click();
        })
      );
    pathSetting.settingEl.style.display = this.plugin.settings.cliPathOverride ? '' : 'none';

    const reconnectSetting = new Setting(containerEl)
      .setName('Apply & reconnect')
      .setDesc('Save the path above and restart the Copilot connection immediately.')
      .addButton((btn) =>
        btn
          .setButtonText('Reconnect')
          .setCta()
          .onClick(async () => {
            await this.plugin.initializeCopilotClient();
            this.display();
          })
      );
    reconnectSetting.settingEl.style.display = this.plugin.settings.cliPathOverride ? '' : 'none';

    // ── Default model ───────────────────────────────────────────────────────────

    new Setting(containerEl)
      .setName('Model catalog')
      .setDesc('Retry loading available models after a connection or network failure.')
      .addButton((btn) =>
        btn.setButtonText('Retry').onClick(async () => {
          if (await this.fetchModels()) this.display();
        })
      );

    // Default model setting
    const defaultModelSetting = new Setting(containerEl)
      .setName('Default model')
      .setDesc('Model to use for requests when no per-action override is set');
    this.addModelDropdown(
      defaultModelSetting,
      this.plugin.settings.defaultModel,
      false,
      async (value) => {
        this.plugin.settings.defaultModel = value || 'auto';
        await this.plugin.saveSettings();
      },
    );

    new Setting(containerEl)
      .setName('Actions')
      .setDesc('Configure the actions available in the action palette. Each action has a system prompt and a user prompt.')
      .setHeading();

    this.plugin.settings.actions.forEach((action, index) => {
      const wrapper = containerEl.createDiv({ cls: 'copilot-action-block' });

      new Setting(wrapper)
        .setName(action.icon + ' ' + action.name)
        .setHeading()
        .addButton((btn) =>
          btn
            .setButtonText('Delete')
            .setClass('copilot-action-delete')
            .onClick(() => {
              this.plugin.settings.actions.splice(index, 1);
              void this.plugin.saveSettings().then(() => this.display());
            })
        );

      new Setting(wrapper)
        .setName('Name')
        .addText((text) =>
          text.setValue(action.name).onChange(async (value) => {
            this.plugin.settings.actions[index].name = value;
            await this.plugin.saveSettings();
          })
        );

      new Setting(wrapper)
        .setName('Icon')
        .setDesc('Emoji or short label')
        .addText((text) =>
          text.setValue(action.icon).onChange(async (value) => {
            this.plugin.settings.actions[index].icon = value;
            await this.plugin.saveSettings();
          })
        );

      new Setting(wrapper)
        .setName('Replace selection')
        .setDesc('If enabled, replaces selected text. If disabled, adds result after selection.')
        .addToggle((toggle) =>
          toggle.setValue(action.replaceSelection ?? false).onChange(async (value) => {
            this.plugin.settings.actions[index].replaceSelection = value;
            await this.plugin.saveSettings();
          })
        );

      const actionModelSetting = new Setting(wrapper)
        .setName('Model')
        .setDesc('Override the default model for this action');
      this.addModelDropdown(
        actionModelSetting,
        action.model || '',
        true,
        async (value) => {
          this.plugin.settings.actions[index].model = value || undefined;
          await this.plugin.saveSettings();
        },
      );

      new Setting(wrapper)
        .setName('System prompt')
        .addTextArea((ta) => {
          ta.setValue(action.system).onChange(async (value) => {
            this.plugin.settings.actions[index].system = value;
            await this.plugin.saveSettings();
          });
          ta.inputEl.rows = 3;
          ta.inputEl.addClass('copilot-textarea-full-width');
        });

      new Setting(wrapper)
        .setName('Prompt')
        .addTextArea((ta) => {
          ta.setValue(action.prompt).onChange(async (value) => {
            this.plugin.settings.actions[index].prompt = value;
            await this.plugin.saveSettings();
          });
          ta.inputEl.rows = 3;
          ta.inputEl.addClass('copilot-textarea-full-width');
        });
    });

    new Setting(containerEl).addButton((btn) =>
      btn
        .setButtonText('+ Add action')
        .setCta()
        .onClick(async () => {
          this.plugin.settings.actions.push({
            name: 'New Action',
            icon: '🧠',
            system: 'You are an AI assistant that follows instruction extremely well. Help as much as you can.',
            prompt: '',
            replaceSelection: false,
          });
          await this.plugin.saveSettings();
          this.display();
        })
    );
  }
}
