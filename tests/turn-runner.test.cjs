const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSource } = require('./helpers/load-source.cjs');
const { fakeTimers } = require('./helpers/fake-timers.cjs');

const { runTurn, INACTIVITY_LIMIT_MS, ABORT_CONFIRM_MS, INACTIVITY_MESSAGE } = loadSource('turnRunner.ts');

function fakeSession({ sendError } = {}) {
  const handlers = new Set();
  const session = {
    sent: [],
    aborts: 0,
    on(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    async send(options) {
      session.sent.push(options.prompt);
      if (sendError) throw sendError;
      return 'message-id';
    },
    async abort() {
      session.aborts++;
    },
    emit(type, data = {}) {
      for (const handler of [...handlers]) handler({ type, data });
    },
    get subscriberCount() {
      return handlers.size;
    },
  };
  return session;
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('a turn completes on session.idle with the streamed text', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const deltas = [];
  const turn = runTurn(session, 'hi', { timers, onDelta: (d) => deltas.push(d) });
  session.emit('assistant.message_delta', { deltaContent: 'Hel' });
  session.emit('assistant.message_delta', { deltaContent: 'lo' });
  session.emit('session.idle');
  assert.deepEqual(await turn, { status: 'completed', text: 'Hello' });
  assert.deepEqual(deltas, ['Hel', 'lo']);
  assert.deepEqual(session.sent, ['hi']);
  assert.equal(session.subscriberCount, 0);
  assert.equal(timers.pendingCount, 0);
});

test('a turn longer than 60 seconds completes', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const turn = runTurn(session, 'long', { timers });
  for (let i = 0; i < 20; i++) {
    timers.advance(30_000);
    session.emit('assistant.message_delta', { deltaContent: '.' });
  }
  session.emit('session.idle');
  const result = await turn;
  assert.equal(result.status, 'completed');
  assert.equal(result.text.length, 20);
  assert.equal(session.aborts, 0);
});

test('a completed turn without deltas uses the final message', async () => {
  const session = fakeSession();
  const turn = runTurn(session, 'hi', { timers: fakeTimers() });
  session.emit('assistant.message', { content: 'Final answer' });
  session.emit('session.idle');
  assert.deepEqual(await turn, { status: 'completed', text: 'Final answer' });
});

test('5 minutes without events stops the turn on the CLI', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const turn = runTurn(session, 'hi', { timers });
  session.emit('assistant.message_delta', { deltaContent: 'partial' });
  timers.advance(INACTIVITY_LIMIT_MS - 1);
  assert.equal(session.aborts, 0);
  timers.advance(1);
  assert.equal(session.aborts, 1);
  session.emit('assistant.message_delta', { deltaContent: ' late' });
  session.emit('session.idle');
  assert.deepEqual(await turn, {
    status: 'inactive', text: 'partial', error: INACTIVITY_MESSAGE, cancelConfirmed: true,
  });
});

test('any event restarts the inactivity limit', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const turn = runTurn(session, 'hi', { timers });
  for (let i = 0; i < 4; i++) {
    timers.advance(INACTIVITY_LIMIT_MS - 1000);
    session.emit('tool.execution_start', {});
  }
  assert.equal(session.aborts, 0);
  session.emit('session.idle');
  assert.equal((await turn).status, 'completed');
});

test('cancel stops the turn on the CLI and ignores later output', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const controller = new AbortController();
  const deltas = [];
  const turn = runTurn(session, 'hi', { timers, signal: controller.signal, onDelta: (d) => deltas.push(d) });
  session.emit('assistant.message_delta', { deltaContent: 'before' });
  controller.abort();
  assert.equal(session.aborts, 1);
  session.emit('assistant.message_delta', { deltaContent: ' after' });
  let settled = false;
  turn.then(() => { settled = true; });
  await flush();
  assert.equal(settled, false, 'the turn waits for the CLI to confirm');
  session.emit('session.idle');
  assert.deepEqual(await turn, { status: 'cancelled', text: 'before', cancelConfirmed: true });
  assert.deepEqual(deltas, ['before']);
  assert.equal(session.subscriberCount, 0);
});

test('a cancel the CLI does not confirm ends after 10 seconds', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const controller = new AbortController();
  const turn = runTurn(session, 'hi', { timers, signal: controller.signal });
  controller.abort();
  timers.advance(ABORT_CONFIRM_MS - 1);
  let settled = false;
  turn.then(() => { settled = true; });
  await flush();
  assert.equal(settled, false);
  timers.advance(1);
  assert.deepEqual(await turn, { status: 'cancelled', text: '', cancelConfirmed: false });
  assert.equal(session.subscriberCount, 0);
});

test('a cancel before the turn starts sends nothing', async () => {
  const session = fakeSession();
  const controller = new AbortController();
  controller.abort();
  const result = await runTurn(session, 'hi', { timers: fakeTimers(), signal: controller.signal });
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(session.sent, []);
});

test('session.error fails the turn, keeps the text and ignores later output', async () => {
  const session = fakeSession();
  const timers = fakeTimers();
  const deltas = [];
  const turn = runTurn(session, 'hi', { timers, onDelta: (d) => deltas.push(d) });
  session.emit('assistant.message_delta', { deltaContent: 'part' });
  session.emit('session.error', { message: 'model unavailable' });
  session.emit('assistant.message_delta', { deltaContent: 'ignored' });
  session.emit('session.idle');
  assert.deepEqual(await turn, { status: 'failed', text: 'part', error: 'model unavailable', cancelConfirmed: true });
  assert.deepEqual(deltas, ['part']);
  assert.equal(session.aborts, 0);
});

test('a rejected send fails the turn', async () => {
  const session = fakeSession({ sendError: new Error('Client not connected') });
  const timers = fakeTimers();
  const result = await runTurn(session, 'hi', { timers });
  assert.deepEqual(result, { status: 'failed', text: '', error: 'Client not connected' });
  assert.equal(session.subscriberCount, 0);
  assert.equal(timers.pendingCount, 0);
});

test('an abort that throws still ends the turn after the confirm time', async () => {
  const session = fakeSession();
  session.abort = async () => { throw new Error('connection closed'); };
  const timers = fakeTimers();
  const controller = new AbortController();
  const turn = runTurn(session, 'hi', { timers, signal: controller.signal });
  controller.abort();
  await flush();
  timers.advance(ABORT_CONFIRM_MS);
  assert.deepEqual(await turn, { status: 'cancelled', text: '', cancelConfirmed: false });
});
