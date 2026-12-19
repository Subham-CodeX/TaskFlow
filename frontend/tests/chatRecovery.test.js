import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecoveryQueue } from '../src/services/chatRecovery.js';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
test('concurrent triggers coalesce into one trailing recovery', async () => {
  const gate = deferred(); let calls = 0; let active = 0; let peak = 0;
  const queue = createRecoveryQueue(async () => { calls++; active++; peak = Math.max(peak, active); if (calls === 1) await gate.promise; active--; });
  const first = queue.request(); await queue.request(); await queue.request(); gate.resolve(); await first;
  assert.equal(calls, 2); assert.equal(peak, 1);
});
test('cleanup discards pending and future requests', async () => {
  const gate = deferred(); let calls = 0;
  const queue = createRecoveryQueue(async () => { calls++; await gate.promise; });
  const first = queue.request(); await queue.request(); queue.stop(); gate.resolve(); await first; await queue.request(); assert.equal(calls, 1);
});
test('failure does not disable later recovery', async () => {
  let calls = 0; let errors = 0;
  const queue = createRecoveryQueue(async () => { if (++calls === 1) throw Error('offline'); }, () => errors++);
  await queue.request(); await queue.request(); assert.equal(calls, 2); assert.equal(errors, 1);
});
