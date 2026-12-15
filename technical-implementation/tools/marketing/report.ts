import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createMarketingReport } from '../../shared/marketing-report.js';
import { monthlyDrafts, queueMonthlyReports } from '../../server/src/marketing-monthly.js';

try {
  const args = process.argv.slice(2);
  const preview = args.length === 4 && args[2] === '--dry-run';
  const queue = args.length === 3 && args[2] === '--outbox';
  if (args[0] !== '--input' || !args[1] || (args.length !== 2 && !preview && !queue)) {
    throw new Error('MARKETING_REPORT_USAGE: --input events.json [--dry-run YYYY-MM-DD | --outbox]');
  }
  const input = resolve(args[1]);
  const info = await stat(input);
  if (!info.isFile() || info.size > 5_000_000) throw new Error('MARKETING_REPORT_INPUT_TOO_LARGE');
  const bytes = await readFile(input);
  if (bytes.length > 5_000_000) throw new Error('MARKETING_REPORT_INPUT_TOO_LARGE');
  let data: unknown;
  try { data = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('MARKETING_REPORT_JSON_INVALID'); }
  const report = createMarketingReport(data);
  if (preview) {
    const date = new Date(`${args[3]}T00:00:00Z`);
    if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== args[3]) {
      throw new Error('MARKETING_REPORT_DATE_INVALID');
    }
    console.log(JSON.stringify(monthlyDrafts(report, date), null, 2));
  } else if (queue) {
    console.log(JSON.stringify(await queueMonthlyReports(report, new Date(), resolve('marketing-outbox'))));
  } else {
    console.log(JSON.stringify(report, null, 2));
  }
} catch (error) {
  const message = error instanceof Error && error.message.startsWith('MARKETING_REPORT_')
    ? error.message : 'MARKETING_REPORT_IO_ERROR';
  console.error(message);
  process.exitCode = 1;
}
