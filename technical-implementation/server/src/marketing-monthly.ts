import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MarketingReport } from '../../shared/marketing-report.js';

// Only local sample mailboxes are available. Event data cannot select a path or address.
const mailboxes = new Map([
  ['header-sample', 'header'],
  ['detail-sample', 'property-detail'],
  ['featured-sample', 'featured-listing'],
]);

export function monthlyDrafts(report: MarketingReport, date: Date) {
  if (!Number.isFinite(date.valueOf())) throw new Error('MARKETING_REPORT_DATE_INVALID');
  if (date.getUTCDate() !== 1) return [];
  const previous = new Date(date);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  const month = previous.toISOString().slice(0, 7);
  if (report.period.month !== month) throw new Error('MARKETING_REPORT_WRONG_MONTH');
  return report.placements.map(row => {
    const mailbox = mailboxes.get(row.id);
    if (!mailbox) throw new Error('MARKETING_REPORT_DESTINATION_UNAPPROVED');
    const body = [
      `Sample report for ${mailbox}, ${month} UTC`,
      `Impressions: ${row.impressions}`,
      `Unique outbound clicks: ${row.uniqueOutboundClicks}`,
      `Effective cost per click: ${row.effectiveCostPerClick}`,
      `Comparison with the $2.50–$4.50 course example: ${row.comparisonToCourseExample}`,
    ].join('\n') + '\n';
    return { mailbox, month, body };
  });
}

export async function queueMonthlyReports(report: MarketingReport, date: Date, outbox: string) {
  const drafts = monthlyDrafts(report, date);
  let queued = 0;
  for (const draft of drafts) {
    const folder = join(outbox, draft.mailbox);
    const file = join(folder, `${draft.month}.txt`);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      await writeFile(file, draft.body, { flag: 'wx', mode: 0o600 });
      queued++;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (await readFile(file, 'utf8') !== draft.body) throw new Error('MARKETING_REPORT_DRAFT_CONFLICT');
    }
  }
  return { queued, unchanged: drafts.length - queued };
}
