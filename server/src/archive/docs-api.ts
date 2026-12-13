import { ProviderError } from '../errors';
import type { RawBody, RawLists } from './read-archive';

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const DOCS = 'https://docs.googleapis.com/v1/documents';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

/** What an HTTP failure means, from its status only: a response body can echo entry text, so it is never read (FR-A03). */
function failure(status: number, retryAfterMs?: number): ProviderError {
  if (status === 401) return new ProviderError('AUTH_REVOKED');
  if (status === 403 || status === 404) return new ProviderError('PERMISSION_DENIED');
  if (status === 429 || status >= 500) return new ProviderError('TRANSIENT', retryAfterMs);
  return new ProviderError('UNKNOWN');
}

async function send(accessToken: () => Promise<string>, fetchImpl: FetchLike, url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, headers: { authorization: `Bearer ${await accessToken()}`, ...(init.headers as Record<string, string>) } });
  } catch {
    throw new ProviderError('TRANSIENT');
  }
  if (!res.ok) {
    const seconds = Number(res.headers.get('retry-after'));
    throw failure(res.status, Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined);
  }
  return res;
}

/**
 * Read-only access to the archive (spec 004 FR-A01): the only thing it can do is GET a document.
 * The archive is read with `documents.readonly`, so Google would refuse a write as well.
 */
export function createArchiveReader(o: { accessToken: () => Promise<string>; fetchImpl?: FetchLike }) {
  const fetchImpl = o.fetchImpl ?? ((u, i) => fetch(u, i));
  return {
    /** The body and lists of one tab (the first by default), and how many tabs the document has. */
    async getDocument(id: string, tab = 0): Promise<{ body: RawBody; lists: RawLists; tabCount: number }> {
      const res = await send(o.accessToken, fetchImpl, `${DOCS}/${encodeURIComponent(id)}?includeTabsContent=true`, { method: 'GET' });
      const doc = (await res.json()) as { tabs?: { documentTab?: { body?: RawBody; lists?: RawLists }; childTabs?: unknown[] }[]; body?: RawBody; lists?: RawLists };
      if (!doc.tabs) return { body: doc.body ?? { content: [] }, lists: doc.lists ?? {}, tabCount: 1 };
      const t = doc.tabs[tab];
      if (!t) throw new Error(`the document has no tab ${tab} (it has ${doc.tabs.length})`);
      return { body: t.documentTab?.body ?? { content: [] }, lists: t.documentTab?.lists ?? {}, tabCount: doc.tabs.length };
    },
  };
}

/** Writing the tool's own month documents: batches with backoff, and the trash for a month that failed. */
export function createMonthWriter(o: { accessToken: () => Promise<string>; fetchImpl?: FetchLike; sleep?: (ms: number) => Promise<void>; maxTries?: number }) {
  const fetchImpl = o.fetchImpl ?? ((u, i) => fetch(u, i));
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxTries = o.maxTries ?? 6;

  async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn();
      } catch (e) {
        if (!(e instanceof ProviderError) || e.kind !== 'TRANSIENT' || attempt >= maxTries) throw e;
        await sleep(Math.max(e.retryAfterMs ?? 0, 1000 * 2 ** (attempt - 1)));
      }
    }
  }

  return {
    async batchUpdate(documentId: string, requests: object[], requiredRevisionId?: string): Promise<{ revisionId: string }> {
      const res = await withRetry(() =>
        send(o.accessToken, fetchImpl, `${DOCS}/${encodeURIComponent(documentId)}:batchUpdate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ requests, ...(requiredRevisionId ? { writeControl: { requiredRevisionId } } : {}) }),
        }),
      );
      const body = (await res.json()) as { writeControl?: { requiredRevisionId?: string } };
      // Without the revision there is nothing to pin the next write to: a write with no revision is never sent.
      const revisionId = body.writeControl?.requiredRevisionId;
      if (!revisionId) throw new ProviderError('UNKNOWN');
      return { revisionId };
    },
    async trash(fileId: string): Promise<void> {
      await withRetry(() =>
        send(o.accessToken, fetchImpl, `${DRIVE}/${encodeURIComponent(fileId)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }),
      );
    },
  };
}
