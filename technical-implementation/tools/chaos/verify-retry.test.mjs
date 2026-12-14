import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyRetry } from './verify-retry.mjs';
const job = { id: '7', state: 'failed', attemptsMade: 3, failedReason: 'UPSTREAM_HTTP_500' };
const log = waits => [0, waits[0], waits[0] + waits[1]].map((ms, index) => JSON.stringify({ event: 'sync_attempt', jobId: '7', attempt: index + 1, at: new Date(ms).toISOString() })).join('\n') + '\n' + JSON.stringify({ event: 'sync_failed', jobId: '7', attempt: 3 });
test('accepts three observed attempts with the configured 2/4-second backoff', () => {
  assert.deepEqual(verifyRetry(job, log([2000, 4000])).observedRetryWaitsMs, [2000, 4000]);
});
test('rejects immediate retries and an incorrect final queue state', () => {
  assert.throws(() => verifyRetry(job, log([0, 0])));
  assert.throws(() => verifyRetry({ ...job, state: 'completed' }, log([2000, 4000])));
});
test('requires logs for the same job and an actual retained final failure', () => {
  assert.throws(() => verifyRetry({ ...job, id: '8' }, log([2000, 4000])));
  assert.throws(() => verifyRetry(job, log([2000, 4000]).split('\n').slice(0, -1).join('\n')));
});
