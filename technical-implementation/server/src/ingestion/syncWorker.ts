import { Queue, Worker, type JobsOptions } from 'bullmq';
import type { Pool } from 'pg';
import { fetchClassroomListings, SyncError } from './fetchListings.js';
import type { Property } from '../../../shared/types.js';

export const queueName = 'mls-sync-queue';
export const syncJobOptions: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: 50,
  removeOnFail: false,
};
export interface SyncConfig { redisHost: string; redisPort: number; endpoint: string }
export interface SyncStore { save(records: Property[]): Promise<void> }
export function postgresSyncStore(pool: Pool): SyncStore {
  return { save: async records => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const row of records) {
        await client.query(`INSERT INTO properties (id,title,street,city,state,zip_code,price,bedrooms,bathrooms,square_feet,image_url,image_alt,property_type)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
          ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title,street=EXCLUDED.street,city=EXCLUDED.city,state=EXCLUDED.state,zip_code=EXCLUDED.zip_code,price=EXCLUDED.price,bedrooms=EXCLUDED.bedrooms,bathrooms=EXCLUDED.bathrooms,square_feet=EXCLUDED.square_feet,image_url=EXCLUDED.image_url,image_alt=EXCLUDED.image_alt,property_type=EXCLUDED.property_type`,
        [row.id,row.title,row.address.street,row.address.city,row.address.state,row.address.zipCode,row.price,row.bedrooms,row.bathrooms,row.squareFeet,row.imageUrl,row.imageAlt,row.propertyType]);
      }
      await client.query('COMMIT');
    } catch { await client.query('ROLLBACK'); throw new SyncError('DATABASE_UNAVAILABLE'); }
    finally { client.release(); }
  } };
}
export async function runSync(endpoint: string, store: SyncStore, fetcher: typeof fetch = fetch): Promise<number> {
  const records = await fetchClassroomListings(endpoint, fetcher);
  if (records.length) await store.save(records);
  return records.length;
}
export function startSync(config: SyncConfig, store: SyncStore) {
  const common = { host: config.redisHost, port: config.redisPort, connectTimeout: 2000 };
  const queue = new Queue(queueName, {
    connection: { ...common, maxRetriesPerRequest: 1, enableOfflineQueue: false },
    defaultJobOptions: syncJobOptions,
  });
  const worker = new Worker(queueName, async job => {
    console.log(JSON.stringify({ at: new Date().toISOString(), event: 'sync_attempt', jobId: job.id, attempt: job.attemptsMade + 1 }));
    try { return { count: await runSync(config.endpoint, store) }; }
    catch (error) { throw new SyncError(error instanceof SyncError ? error.code : 'SYNC_UNAVAILABLE'); }
  }, { connection: { ...common, maxRetriesPerRequest: null }, concurrency: 1 });
  queue.on('error', () => { console.error('Sync queue unavailable.'); });
  worker.on('error', () => { console.error('Sync worker unavailable.'); });
  worker.on('failed', (job, error) => {
    const attempt = job?.attemptsMade ?? 0;
    const failed = attempt >= (job?.opts.attempts ?? 3);
    console.log(JSON.stringify({ at: new Date().toISOString(), event: failed ? 'sync_failed' : 'sync_retry', jobId: job?.id, attempt, nextDelayMs: failed ? null : 2000 * (2 ** (attempt - 1)), reason: error instanceof SyncError ? error.code : 'SYNC_UNAVAILABLE' }));
  });
  worker.on('completed', (job, result: { count: number }) => {
    console.log(JSON.stringify({ at: new Date().toISOString(), event: 'sync_completed', jobId: job.id, count: result.count }));
  });
  return {
    enqueue: async () => {
      const job = await queue.add('classroom-sync', {}, { deduplication: { id: 'classroom-sync' } });
      if (!job.id) throw new SyncError('QUEUE_UNAVAILABLE');
      return job.id;
    },
    close: async () => { await worker.close(); await queue.close(); },
  };
}
