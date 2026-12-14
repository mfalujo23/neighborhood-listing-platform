import assert from 'node:assert/strict';

export function verifyRetry(job, logs) {
  assert.equal(job.state, 'failed');
  assert.equal(job.attemptsMade, 3);
  assert.equal(job.failedReason, 'UPSTREAM_HTTP_500');
  const events = logs.split(/\r?\n/).flatMap(line => {
    const start = line.indexOf('{');
    if (start < 0) return [];
    try { return [JSON.parse(line.slice(start))]; } catch { return []; }
  });
  const attempts = events.filter(event => event.event === 'sync_attempt' && event.jobId === job.id);
  assert.deepEqual(attempts.map(event => event.attempt), [1, 2, 3]);
  const gaps = [1, 2].map(index => Date.parse(attempts[index].at) - Date.parse(attempts[index - 1].at));
  assert.ok(gaps[0] >= 1800 && gaps[0] < 15000, `First retry wait was ${gaps[0]}ms`);
  assert.ok(gaps[1] >= 3800 && gaps[1] < 20000, `Second retry wait was ${gaps[1]}ms`);
  assert.ok(events.some(event => event.event === 'sync_failed' && event.jobId === job.id && event.attempt === 3));
  return { totalAttempts: 3, observedRetryWaitsMs: gaps, failedJobRetained: true, reason: 'UPSTREAM_HTTP_500' };
}
