import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { createApp, type Database } from './app.js';
import { postgresSyncStore, startSync } from './ingestion/syncWorker.js';

// Docker supplies environment variables directly. This path supports local development.
dotenv.config({ path: process.env.ENV_FILE || resolve(process.cwd(), '../.env') });
const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid port.');
const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  connectionTimeoutMillis: 2000,
  query_timeout: 5000,
  max: 10,
});
pool.on('error', () => { console.error('Database connection unavailable.'); });
const db: Database = { query: async (sql, values) => pool.query(sql, values) };
const enabled = process.env.ENABLE_CLASSROOM_SYNC === 'true';
const redisPort = Number(process.env.REDIS_PORT || 6379);
if (enabled && (!process.env.ADMIN_API_KEY || process.env.ADMIN_API_KEY.length < 32)) throw new Error('Classroom sync requires a private admin key of at least 32 characters.');
if (enabled && (!Number.isInteger(redisPort) || redisPort < 1 || redisPort > 65535)) throw new Error('REDIS_PORT must be a valid port.');
const sync = enabled ? startSync({
  redisHost: process.env.REDIS_HOST || 'redis', redisPort,
  endpoint: process.env.RESO_API_BASE_URL || 'http://controlled-upstream:5050/properties',
}, postgresSyncStore(pool)) : undefined;
const server = createApp(db, process.env.FRONTEND_URL, { adminKey: process.env.ADMIN_API_KEY, enqueueSync: sync?.enqueue }).listen(port, '0.0.0.0', () => {
  console.log(`Server running on port ${port}`);
});
function shutdown() {
  server.close(() => { void (async () => { await sync?.close(); await pool.end(); process.exit(0); })(); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
