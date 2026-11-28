import type { SessionEvent } from '@microsoft/copilot-sdk';

// Runs one turn (prompt and reply) on a Copilot session, for chat and editor
// actions alike. A turn ends on completion, cancel, a CLI error or inactivity;
// it never has a fixed total time limit. See fix-turn-timeout-and-cancel.

/** The part of a CopilotSession a turn needs; tests pass a fake. */
export interface TurnSession {
  send(options: { prompt: string }): Promise<unknown>;
  on(handler: (event: SessionEvent) => void): () => void;
  abort(): Promise<void>;
}

export type TurnStatus = 'completed' | 'cancelled' | 'failed' | 'inactive';

export interface TurnResult {
  status: TurnStatus;
  /** Reply text received so far (the full reply when completed). */
  text: string;
  /** Reason for `failed` and `inactive`. */
  error?: string;
  /** For turns that did not complete: whether the CLI confirmed the end with `session.idle`. */
  cancelConfirmed?: boolean;
}

export interface TurnTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface RunTurnOptions {
  /** Called with each streamed chunk while the turn is running, never afterwards. */
  onDelta?: (delta: string) => void;
  /** Aborting it cancels the turn on the CLI. */
  signal?: AbortSignal;
  inactivityMs?: number;
  abortConfirmMs?: number;
  timers?: TurnTimers;
}

/** A turn ends when the CLI sends no event for this long. */
export const INACTIVITY_LIMIT_MS = 5 * 60_000;
/** How long to wait for the CLI to confirm a cancel or error with `session.idle`. */
export const ABORT_CONFIRM_MS = 10_000;
export const INACTIVITY_MESSAGE = 'Copilot did not respond for 5 minutes.';

const defaultTimers: TurnTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function runTurn(session: TurnSession, prompt: string, options: RunTurnOptions = {}): Promise<TurnResult> {
  const {
    onDelta,
    signal,
    inactivityMs = INACTIVITY_LIMIT_MS,
    abortConfirmMs = ABORT_CONFIRM_MS,
    timers = defaultTimers,
  } = options;

  if (signal?.aborted) {
    return Promise.resolve({ status: 'cancelled', text: '', cancelConfirmed: true });
  }

  return new Promise<TurnResult>((resolve) => {
    let phase: 'running' | 'ending' | 'done' = 'running';
    let text = '';
    let finalMessage = '';
    let endStatus: Exclude<TurnStatus, 'completed'> = 'cancelled';
    let endError: string | undefined;
    let inactivityTimer: unknown = null;
    let confirmTimer: unknown = null;
    let unsubscribe: () => void = () => {};

    const clearTimers = () => {
      if (inactivityTimer !== null) timers.clearTimeout(inactivityTimer);
      if (confirmTimer !== null) timers.clearTimeout(confirmTimer);
      inactivityTimer = confirmTimer = null;
    };

    const finish = (result: TurnResult) => {
      if (phase === 'done') return;
      phase = 'done';
      clearTimers();
      unsubscribe();
      signal?.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const endedResult = (cancelConfirmed: boolean): TurnResult => ({
      status: endStatus,
      text,
      ...(endError !== undefined ? { error: endError } : {}),
      cancelConfirmed,
    });

    // Stop forwarding output, optionally ask the CLI to stop, and wait for it
    // to report idle (or give up after abortConfirmMs).
    const startEnding = (status: Exclude<TurnStatus, 'completed'>, error: string | undefined, abortOnCli: boolean) => {
      if (phase !== 'running') return;
      phase = 'ending';
      endStatus = status;
      endError = error;
      if (inactivityTimer !== null) timers.clearTimeout(inactivityTimer);
      inactivityTimer = null;
      if (abortOnCli) {
        session.abort().catch(() => { /* the confirm timer still ends the turn */ });
      }
      confirmTimer = timers.setTimeout(() => finish(endedResult(false)), abortConfirmMs);
    };

    const armInactivity = () => {
      if (inactivityTimer !== null) timers.clearTimeout(inactivityTimer);
      inactivityTimer = timers.setTimeout(() => startEnding('inactive', INACTIVITY_MESSAGE, true), inactivityMs);
    };

    function onAbort() {
      startEnding('cancelled', undefined, true);
    }

    // Subscribe before sending so no early event is missed.
    unsubscribe = session.on((event) => {
      if (phase === 'done') return;
      if (phase === 'running') armInactivity();
      switch (event.type) {
        case 'assistant.message_delta':
          if (phase === 'running') {
            const delta = event.data.deltaContent || '';
            text += delta;
            if (delta) onDelta?.(delta);
          }
          break;
        case 'assistant.message':
          if (phase === 'running' && event.data.content) finalMessage = event.data.content;
          break;
        case 'session.error':
          startEnding('failed', event.data.message || 'Unknown error', false);
          break;
        case 'session.idle':
          if (phase === 'running') {
            finish({ status: 'completed', text: text || finalMessage });
          } else {
            finish(endedResult(true));
          }
          break;
      }
    });

    signal?.addEventListener('abort', onAbort);
    armInactivity();

    session.send({ prompt }).catch((error: unknown) => {
      if (phase !== 'running') return;
      finish({ status: 'failed', text, error: error instanceof Error ? error.message : String(error) });
    });
  });
}
