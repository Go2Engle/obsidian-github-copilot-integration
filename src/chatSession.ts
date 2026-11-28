import { CopilotSession } from '@microsoft/copilot-sdk';
import type CopilotPlugin from './main';
import { denyAllTools } from './sessionPolicy';
import { ChatThread } from './chatTypes';
import { runTurn, type RunTurnOptions, type TurnResult } from './turnRunner';

// ── Chat Session Manager ───────────────────────────────────────────────────────

/** Timing overrides for runTurn; only tests pass them. */
type TurnTimingOptions = Pick<RunTurnOptions, 'inactivityMs' | 'abortConfirmMs' | 'timers'>;

export class ChatSessionManager {
  private plugin: CopilotPlugin;
  private activeSessions: Map<string, CopilotSession>;
  private turnTiming: TurnTimingOptions;

  constructor(plugin: CopilotPlugin, turnTiming: TurnTimingOptions = {}) {
    this.plugin = plugin;
    this.activeSessions = new Map();
    this.turnTiming = turnTiming;
  }

  /**
   * Get or create a Copilot session for a thread
   */
  async getOrCreateSession(thread: ChatThread): Promise<CopilotSession | null> {
    if (!this.plugin.copilotClient) {
      console.error('Copilot client not initialized');
      return null;
    }

    // Return existing session if available
    if (this.activeSessions.has(thread.id)) {
      return this.activeSessions.get(thread.id)!;
    }

    try {
      // Create new session
      const session = await this.plugin.copilotClient.createSession({
        model: thread.model,
        events: {
          streaming: true,
          includeSubAgentStreamingEvents: false,
        },
        // No tool runs until the approval dialog exists (ADR 0009).
        permissions: {
          onRequest: denyAllTools,
        },
        workingDirectory: this.plugin.workspaceDirectory ?? undefined,
        systemMessage: {
          content: 'You are a helpful AI assistant integrated into Obsidian. When helping users with their documents, provide suggestions, explanations, and content they can use. Never attempt to create, modify, or save files yourself - only provide the content or suggestions. If the user asks you to make changes to their document, provide the modified content that they can review and apply.',
        },
      });

      this.activeSessions.set(thread.id, session);
      return session;
    } catch (error) {
      console.error('Failed to create Copilot session:', error);
      return null;
    }
  }

  /**
   * Run one turn in the thread's session. Output reaches onDelta only while
   * the turn runs; aborting the signal cancels the turn on the CLI.
   */
  async sendMessage(
    thread: ChatThread,
    content: string,
    onDelta: (deltaContent: string) => void,
    signal?: AbortSignal
  ): Promise<TurnResult> {
    const session = await this.getOrCreateSession(thread);
    if (!session) {
      throw new Error('Failed to create session');
    }

    const result = await runTurn(session, content, { ...this.turnTiming, onDelta, signal });

    // The CLI did not confirm the end of the turn: the session may still be
    // busy, so the next message in this thread gets a new one.
    if (result.cancelConfirmed === false) {
      this.dropSession(thread.id);
    }
    return result;
  }

  /** Forget a session at once and disconnect it in the background. */
  private dropSession(threadId: string): void {
    const session = this.activeSessions.get(threadId);
    if (!session) return;
    this.activeSessions.delete(threadId);
    session.disconnect().catch((error: unknown) => {
      console.error('Error disconnecting session:', error);
    });
  }

  /**
   * Destroy a specific session
   */
  async destroySession(threadId: string): Promise<void> {
    const session = this.activeSessions.get(threadId);
    if (session) {
      try {
        await session.disconnect();
      } catch (error) {
        console.error('Error destroying session:', error);
      }
      this.activeSessions.delete(threadId);
    }
  }

  /**
   * Destroy all active sessions
   */
  async destroyAllSessions(): Promise<void> {
    const destroyPromises = Array.from(this.activeSessions.keys()).map((threadId) =>
      this.destroySession(threadId)
    );
    await Promise.all(destroyPromises);
    this.activeSessions.clear();
  }

  /**
   * Check if a session exists for a thread
   */
  hasSession(threadId: string): boolean {
    return this.activeSessions.has(threadId);
  }
}
