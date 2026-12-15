import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../src/app.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.MARKETING_DEMO_PORT || 3066);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local demo port.');
const database = new PGlite();
await database.exec(await readFile(resolve(root, 'server/db/init.sql'), 'utf8'));
const origin = `http://127.0.0.1:${port}`;
const api = createApp({ query: (text, values) => database.query(text, values) }, origin);
const app = express();
app.disable('x-powered-by');
app.use((request, response, next) => request.path.startsWith('/api/') || request.path === '/health'
  ? api(request, response, next) : next());
app.use(express.static(resolve(root, 'client/dist'), { index: false }));
app.get(['/', '/marketing-demo', '/marketing-demo/agent/:agentId'], (_request, response) => {
  response.sendFile(resolve(root, 'client/dist/index.html'));
});
app.use((_request, response) => { response.status(404).send('Not found.'); });
const server = app.listen(port, '127.0.0.1', () => console.log(`Classroom marketing preview: ${origin}/marketing-demo`));
server.on('error', () => { void database.close().finally(() => { process.exitCode = 1; }); });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  server.close(() => { void database.close().finally(() => process.exit()); });
});
