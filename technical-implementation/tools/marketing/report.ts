import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createMarketingReport } from '../../shared/marketing-report.js';

try {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--input' || !args[1]) {
    throw new Error('MARKETING_REPORT_USAGE: --input events.json');
  }
  const input = resolve(args[1]);
  const info = await stat(input);
  if (!info.isFile() || info.size > 5_000_000) throw new Error('MARKETING_REPORT_INPUT_TOO_LARGE');
  const bytes = await readFile(input);
  if (bytes.length > 5_000_000) throw new Error('MARKETING_REPORT_INPUT_TOO_LARGE');
  let data: unknown;
  try { data = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('MARKETING_REPORT_JSON_INVALID'); }
  const report = createMarketingReport(data);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  const message = error instanceof Error && error.message.startsWith('MARKETING_REPORT_')
    ? error.message : 'MARKETING_REPORT_IO_ERROR';
  console.error(message);
  process.exitCode = 1;
}
