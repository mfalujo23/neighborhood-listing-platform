export interface MarketingPlacement {
  id: string;
  label: string;
  sampleChargeCents: number;
}

export interface MarketingReportEvent {
  id: string;
  type: 'impression' | 'outbound_click';
  occurredAt: string;
  placementId: string;
  visitorId: string;
  impressionId?: string;
}

export interface MarketingReportInput {
  scope: 'classroom-demo';
  month: string;
  placements: MarketingPlacement[];
  events: MarketingReportEvent[];
}

const fail = (code: string): never => { throw new Error(`MARKETING_REPORT_${code}`); };
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);
function exactKeys(value: Record<string, unknown>, allowed: string[], required = allowed) {
  if (Object.keys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) fail('FIELDS_INVALID');
}
function utcTime(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return fail('TIME_INVALID');
  const time = Date.parse(value);
  const canonical = value.includes('.') ? value : value.replace('Z', '.000Z');
  if (!Number.isFinite(time) || new Date(time).toISOString() !== canonical) return fail('TIME_INVALID');
  return time;
}
function monthBounds(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) return fail('MONTH_INVALID');
  const start = `${value}-01T00:00:00.000Z`;
  const time = utcTime(start);
  const next = new Date(time);
  next.setUTCMonth(next.getUTCMonth() + 1);
  if (next.getUTCFullYear() > 9999) return fail('MONTH_INVALID');
  return { month: value, start, endExclusive: next.toISOString() };
}
function parsePlacement(raw: unknown): MarketingPlacement {
  if (!record(raw)) return fail('PLACEMENT_INVALID');
  exactKeys(raw, ['id', 'label', 'sampleChargeCents']);
  if (!identifier(raw.id) || typeof raw.label !== 'string' || raw.label.length < 1 || raw.label.length > 100
    || raw.label.trim() !== raw.label || /[\u0000-\u001f\u007f]/.test(raw.label)
    || !Number.isSafeInteger(raw.sampleChargeCents) || (raw.sampleChargeCents as number) < 0) return fail('PLACEMENT_INVALID');
  return { id: raw.id, label: raw.label, sampleChargeCents: raw.sampleChargeCents as number };
}
function parseEvent(raw: unknown): MarketingReportEvent {
  if (!record(raw)) return fail('EVENT_INVALID');
  const required = ['id', 'type', 'occurredAt', 'placementId', 'visitorId'];
  exactKeys(raw, [...required, 'impressionId'], required);
  if (!identifier(raw.id) || !identifier(raw.placementId) || !identifier(raw.visitorId)
    || (raw.type !== 'impression' && raw.type !== 'outbound_click')) return fail('EVENT_INVALID');
  utcTime(raw.occurredAt);
  if (raw.type === 'impression' && Object.hasOwn(raw, 'impressionId')) return fail('IMPRESSION_LINK_INVALID');
  if (raw.type === 'outbound_click' && !identifier(raw.impressionId)) return fail('IMPRESSION_LINK_INVALID');
  return {
    id: raw.id, type: raw.type, occurredAt: new Date(raw.occurredAt as string).toISOString(),
    placementId: raw.placementId, visitorId: raw.visitorId,
    ...(raw.type === 'outbound_click' ? { impressionId: raw.impressionId as string } : {}),
  };
}
const sumCents = (values: number[]) => {
  const sum = values.reduce((total, value) => total + BigInt(value), 0n);
  if (sum > BigInt(Number.MAX_SAFE_INTEGER)) return fail('CHARGE_TOTAL_UNSAFE');
  return Number(sum);
};
function cost(charge: number, clicks: number) {
  if (clicks === 0) return { effectiveCostPerClickCents: null, effectiveCostPerClick: 'n.a.', comparisonToCourseExample: 'not applicable' as const };
  const amount = BigInt(charge); const count = BigInt(clicks);
  const rounded = (amount + count / 2n) / count;
  const dollars = `${rounded / 100n}.${(rounded % 100n).toString().padStart(2, '0')}`;
  const comparisonToCourseExample = amount < 250n * count ? 'below' : amount > 450n * count ? 'above' : 'within';
  return { effectiveCostPerClickCents: Number(rounded), effectiveCostPerClick: `$${dollars}`, comparisonToCourseExample };
}

/** Sample visitor IDs must be opaque. Raw events and visitor IDs never appear in the report. */
export function createMarketingReport(input: unknown) {
  if (!record(input)) return fail('INPUT_INVALID');
  exactKeys(input, ['scope', 'month', 'placements', 'events']);
  if (input.scope !== 'classroom-demo') return fail('SCOPE_INVALID');
  const bounds = monthBounds(input.month);
  if (!Array.isArray(input.placements) || input.placements.length < 1 || input.placements.length > 100
    || !Array.isArray(input.events) || input.events.length > 10000) return fail('LIMIT_INVALID');
  const placements = input.placements.map(parsePlacement);
  const known = new Set(placements.map(placement => placement.id));
  if (known.size !== placements.length) return fail('PLACEMENT_DUPLICATE');
  const unique = new Map<string, MarketingReportEvent>();
  for (const raw of input.events) {
    const event = parseEvent(raw);
    if (!known.has(event.placementId)) return fail('PLACEMENT_UNKNOWN');
    const previous = unique.get(event.id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(event)) return fail('EVENT_CONFLICT');
    unique.set(event.id, event);
  }
  const events = [...unique.values()];
  for (const event of events) {
    if (event.type !== 'outbound_click') continue;
    const impression = unique.get(event.impressionId ?? '');
    if (!impression || impression.type !== 'impression' || impression.visitorId !== event.visitorId
      || impression.placementId !== event.placementId || impression.occurredAt > event.occurredAt) return fail('IMPRESSION_LINK_INVALID');
  }
  const inMonth = (event: MarketingReportEvent) => event.occurredAt >= bounds.start && event.occurredAt < bounds.endExclusive;
  const current = events.filter(inMonth);
  const rows = placements.map(placement => {
    const selected = current.filter(event => event.placementId === placement.id);
    const visitors = new Set(selected.filter(event => event.type === 'outbound_click'
      && inMonth(unique.get(event.impressionId ?? '')!)).map(event => event.visitorId));
    return {
      ...placement,
      impressions: selected.filter(event => event.type === 'impression').length,
      uniqueOutboundClicks: visitors.size,
      ...cost(placement.sampleChargeCents, visitors.size),
    };
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const charges = sumCents(rows.map(row => row.sampleChargeCents));
  const clicks = rows.reduce((sum, row) => sum + row.uniqueOutboundClicks, 0);
  return {
    scope: 'classroom-demo' as const,
    notice: 'Sample report. Charges are examples; no billing or customer traffic is claimed.',
    period: bounds,
    definition: 'Unique outbound clicks count each sample visitor once per placement in this UTC month. Both the click and its preceding impression must be in the month.',
    courseExample: { minimumCpcCents: 250, maximumCpcCents: 450, note: 'Assignment comparison example, not a verified current market benchmark.' },
    placements: rows,
    totals: {
      impressions: rows.reduce((sum, row) => sum + row.impressions, 0),
      uniquePlacementVisitorClicks: clicks,
      sampleChargeCents: charges,
      ...cost(charges, clicks),
    },
    validation: {
      duplicateEventsRemoved: input.events.length - events.length,
      validEventsOutsideMonth: events.length - current.length,
      clicksWithImpressionOutsideMonth: current.filter(event => event.type === 'outbound_click'
        && !inMonth(unique.get(event.impressionId ?? '')!)).length,
    },
  };
}
export type MarketingReport = ReturnType<typeof createMarketingReport>;
