import { Queue } from 'bullmq';
import { queueName } from './syncWorker.js';

// Run inside the API container; prints no credentials, request bodies or feed URLs.
const queue = new Queue(queueName, { connection: {
  host: process.env.REDIS_HOST || 'redis', port: Number(process.env.REDIS_PORT || 6379),
  connectTimeout: 2000, maxRetriesPerRequest: 1, enableOfflineQueue: false,
} });
queue.on('error', () => { console.error('Sync queue unavailable.'); });
try {
  await queue.waitUntilReady();
  const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed');
  const failed = await queue.getFailed(0, 4);
  console.log(JSON.stringify({ counts, failed: failed.map(job => ({
    id: job.id, attemptsMade: job.attemptsMade,
    reason: /^[A-Z0-9_]+$/.test(job.failedReason) ? job.failedReason : 'SYNC_UNAVAILABLE',
  })) }, null, 2));
} catch { console.error('Queue inspection unavailable.'); process.exitCode = 1; }
finally { await queue.close(); }
