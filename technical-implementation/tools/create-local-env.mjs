import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const content = [
  'NODE_ENV=production',
  'POSTGRES_USER=prod_re_admin',
  `POSTGRES_PASSWORD=${randomBytes(16).toString('hex')}`,
  'POSTGRES_DB=real_estate_prod',
  'POSTGRES_PORT=5432',
  'PORT=5000',
  'CLIENT_PORT=3000',
  'FRONTEND_URL=http://localhost:3000',
  `ADMIN_API_KEY=${randomBytes(32).toString('hex')}`,
  'ENABLE_CLASSROOM_SYNC=false',
  'REDIS_HOST=redis',
  'REDIS_PORT=6379',
  'RESO_API_BASE_URL=http://controlled-upstream:5050/properties',
  '',
].join('\n');
try {
  await writeFile(new URL('../.env', import.meta.url), content, { flag: 'wx', mode: 0o600 });
  console.log('Created a private .env file. Values were not printed.');
} catch (error) {
  if (error?.code === 'EEXIST') console.error('An .env file already exists. It was not changed.');
  else console.error('Could not create the local environment file.');
  process.exitCode = 1;
}
