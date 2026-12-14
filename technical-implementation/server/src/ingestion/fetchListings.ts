import { isProperty, type Property } from '../../../shared/types.js';

export class SyncError extends Error {
  constructor(public readonly code: string) { super(code); }
}

// This classroom adapter accepts a bounded { value: Property[] } fixture.
// A licensed RESO feed requires its own authenticated, verified field mapping.
export async function fetchClassroomListings(endpoint: string, fetcher: typeof fetch = fetch): Promise<Property[]> {
  const url = new URL(endpoint);
  const local = ['127.0.0.1', 'localhost', 'controlled-upstream'].includes(url.hostname);
  if (url.protocol !== 'http:' || !local || url.username || url.password || url.hash || url.search) {
    throw new SyncError('UNAPPROVED_CLASSROOM_ENDPOINT');
  }
  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(5000), redirect: 'error', headers: { Accept: 'application/json' } });
  } catch { throw new SyncError('UPSTREAM_UNAVAILABLE'); }
  if (!response.ok) { await response.body?.cancel(); throw new SyncError(`UPSTREAM_HTTP_${response.status}`); }
  if (!response.headers.get('content-type')?.includes('application/json')) { await response.body?.cancel(); throw new SyncError('UPSTREAM_INVALID_CONTENT_TYPE'); }
  const reader = response.body?.getReader();
  if (!reader) throw new SyncError('UPSTREAM_INVALID_BODY');
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 1024 * 1024) { await reader.cancel(); throw new SyncError('UPSTREAM_TOO_LARGE'); }
      parts.push(part.value);
    }
  } catch (error) { if (error instanceof SyncError) throw error; throw new SyncError('UPSTREAM_UNAVAILABLE'); }
  let payload: unknown;
  try { payload = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new SyncError('UPSTREAM_INVALID_JSON'); }
  if (typeof payload !== 'object' || payload === null || !('value' in payload) || !Array.isArray(payload.value) || payload.value.length > 50 || !payload.value.every(isProperty)) {
    throw new SyncError('UPSTREAM_INVALID_RECORDS');
  }
  const records: Property[] = payload.value;
  if (new Set(records.map(row => row.id)).size !== records.length || records.some(row => !/^prop-[a-zA-Z0-9-]{1,64}$/.test(row.id))) throw new SyncError('UPSTREAM_INVALID_RECORDS');
  return records;
}
