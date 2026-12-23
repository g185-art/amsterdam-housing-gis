import test from 'node:test';
import assert from 'node:assert/strict';
import { supervise } from '../cloud/supervisor.js';

test('supervisor is off by default', async () => {
  await supervise({}, { run: () => assert.fail('unexpected run') });
});

test('supervisor backs off after failure and resumes the guarded cycle', async () => {
  const stop = new AbortController();
  const delays = [];
  let calls = 0;
  await supervise({ MONITOR_SUPERVISOR_ENABLED: 'true' }, {
    signal: stop.signal, log: () => {}, now: () => 0,
    run: async (_env, { shutdownSignal }) => {
      assert.equal(shutdownSignal, stop.signal);
      if (++calls === 1) throw Error('fixture failure');
    },
    wait: async delay => {
      delays.push(delay);
      if (delays.length === 2) stop.abort();
    },
  });
  assert.deepEqual(delays, [120000, 60000]);
});
