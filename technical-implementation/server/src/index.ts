import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { createApp, type Database } from './app.js';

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
const server = createApp(db, process.env.FRONTEND_URL).listen(port, '0.0.0.0', () => {
  console.log(`Server running on port ${port}`);
});
function shutdown() {
  server.close(() => { void pool.end().then(() => process.exit(0)); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
