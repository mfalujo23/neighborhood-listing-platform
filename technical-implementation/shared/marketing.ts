import { type Property } from './types.js';

export const sampleFeaturedIds = ['prop-103', 'prop-101', 'prop-102'] as const;
export const sampleAgentNames: Readonly<Record<string, string>> = {
  'pasadena-agent': 'Sample Pasadena Agent',
  'los-angeles-agent': 'Sample Los Angeles Agent',
  'long-beach-agent': 'Sample Long Beach Agent',
};
const sampleAgents: Readonly<Record<string, string>> = {
  'prop-101': 'pasadena-agent', 'prop-102': 'los-angeles-agent', 'prop-103': 'long-beach-agent',
};
export interface ContactRecord {
  propertyId: string;
  agentId: string;
  agentName: string;
  destination: string;
  scope: 'classroom-demo' | 'live';
  verified: boolean;
}

/** Only server-owned records and a reviewed host list may select a live destination. */
export function validatedContact(input: unknown, propertyId: string,
  scope: ContactRecord['scope'], verifiedHosts: readonly string[] = []): ContactRecord | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const record = input as ContactRecord;
  if (record.verified !== true || record.propertyId !== propertyId || record.scope !== scope
    || typeof record.agentId !== 'string' || typeof record.agentName !== 'string' || typeof record.destination !== 'string'
    || !/^[a-zA-Z0-9-]{1,64}$/.test(record.agentId)
    || !record.agentName.trim() || record.agentName.length > 100
    || /[\u0000-\u001f\u007f]/.test(record.agentName + record.destination)) return null;
  if (scope === 'classroom-demo') {
    return sampleAgentNames[record.agentId] === record.agentName
      && sampleAgents[propertyId] === record.agentId
      && record.destination === `/marketing-demo/agent/${record.agentId}`
      ? { propertyId, agentId: record.agentId, agentName: record.agentName, destination: record.destination, scope, verified: true } : null;
  }
  try {
    const url = new URL(record.destination);
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || !verifiedHosts.includes(url.hostname) || url.hostname.endsWith('.test')
      || url.hostname.endsWith('.invalid') || url.hostname === 'example.com') return null;
    return { propertyId, agentId: record.agentId, agentName: record.agentName, destination: url.href, scope, verified: true };
  } catch { return null; }
}

export function sampleContact(propertyId: string): ContactRecord | null {
  const agentId = sampleAgents[propertyId];
  if (!agentId) return null;
  return validatedContact({ propertyId, agentId, agentName: sampleAgentNames[agentId]!,
    destination: `/marketing-demo/agent/${agentId}`, scope: 'classroom-demo', verified: true }, propertyId, 'classroom-demo');
}

/** Rank only already-filtered records. A fourth eligible record is not a featured placement. */
export function featuredProperties(properties: readonly Property[], eligibleIds: readonly string[]) {
  const eligible = new Set(eligibleIds);
  const featured = properties.filter(property => eligible.has(property.id)).slice(0, 3);
  const selected = new Set(featured.map(property => property.id));
  return { properties: [...featured, ...properties.filter(property => !selected.has(property.id))], featuredIds: selected };
}

export function headerHeadlineAllowed(headline: string): boolean {
  return headline.trim().length > 0 && [...headline].length <= 60;
}
