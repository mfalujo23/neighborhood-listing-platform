import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// An isolated classroom service. It never contacts an MLS or other external API.
const fixture = await readFile(new URL('./properties.json', import.meta.url), 'utf8');
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'GET') { res.writeHead(405); res.end('{"error":"Method not allowed."}'); return; }
  if (req.url === '/fail') { res.writeHead(500); res.end('{"error":"Controlled classroom failure."}'); return; }
  if (req.url === '/properties') { res.writeHead(200); res.end(fixture); return; }
  res.writeHead(404); res.end('{"error":"Not found."}');
});
server.listen(5050, '0.0.0.0', () => console.log('Classroom fixture listening on port 5050.'));
process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
