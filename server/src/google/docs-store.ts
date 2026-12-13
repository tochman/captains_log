import { ProviderError, RevisionConflict } from '../errors';
import type { Block, DocsBody } from '../journal/docs-model';
import type { InsertPlan, JournalStore } from '../journal/store';

const DOCS = 'https://docs.googleapis.com/v1/documents';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const DOCUMENT = 'application/vnd.google-apps.document';
const MANIFEST_NAME = 'captains-log-manifest.json';

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const blockLength = (b: Block) => (b.kind === 'text' ? b.text.length + 1 : b.kind === 'date' ? 2 : 1);
const lengthOf = (blocks: Block[]) => blocks.reduce((n, b) => n + blockLength(b), 0);
const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * The batchUpdate requests for one plan, applied atomically (research.md §R3/§R4). Blocks are
 * inserted last-first at the same index so they end up in order; then the range is forced to
 * normal paragraph and text style (no inherited heading/bold), and the operation's named range
 * is created. The insertDate shape follows research.md §R5 and still needs the T092 spike.
 */
export function insertRequests(plan: InsertPlan): object[] {
  const index = plan.index;
  const location = { index };
  const requests: object[] = [];
  for (const b of [...plan.blocks].reverse()) {
    requests.push({ insertText: { location, text: b.kind === 'text' ? `${b.text}\n` : '\n' } });
    if (b.kind === 'date') {
      requests.push({
        insertDate: {
          location,
          dateElementProperties: { timestamp: `${b.date}T12:00:00Z`, dateFormat: b.chip.dateFormat, locale: b.chip.locale, timeFormat: 'TIME_FORMAT_DISABLED' },
        },
      });
    }
  }
  // After the text of an existing paragraph, the first inserted newline belongs to that paragraph: leave its style alone (FR-023).
  const range = { startIndex: index + (plan.afterText ? 1 : 0), endIndex: index + lengthOf(plan.blocks) };
  requests.push({ updateParagraphStyle: { range, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
  requests.push({ updateTextStyle: { range, textStyle: {}, fields: 'bold,italic,underline,strikethrough,link' } });
  const { name, fromBlock, toBlock } = plan.operationRange;
  requests.push({
    createNamedRange: {
      name,
      range: { startIndex: index + lengthOf(plan.blocks.slice(0, fromBlock)), endIndex: index + lengthOf(plan.blocks.slice(0, toBlock)) },
    },
  });
  return requests;
}

/** Map a Google error response to a failure kind from its status and reason codes only (FR-043). */
async function failureFor(res: Response, isWrite: boolean): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: { status?: string; errors?: { reason?: string }[] } };
  const reasons = (body.error?.errors ?? []).map((e) => e.reason ?? '');
  // A write pinned to requiredRevisionId is refused with 400 when the document has moved on.
  if (res.status === 400 && isWrite) return new RevisionConflict();
  if (res.status === 401) return new ProviderError('AUTH_REVOKED');
  if (res.status === 403) {
    const rateLimited = body.error?.status === 'RESOURCE_EXHAUSTED' || reasons.some((r) => /rateLimitExceeded/i.test(r));
    return new ProviderError(rateLimited ? 'TRANSIENT' : 'PERMISSION_DENIED');
  }
  if (res.status === 404) return new ProviderError('PERMISSION_DENIED'); // lost access looks like "not found" under drive.file
  if (res.status === 429 || res.status >= 500) return new ProviderError('TRANSIENT');
  return new ProviderError('UNKNOWN');
}

/** The real Drive v3 + Docs v1 JournalStore (contracts/provider-ports.md). */
export function createDocsStore(o: { accessToken: () => Promise<string>; fetchImpl?: FetchLike }): JournalStore {
  const fetchImpl = o.fetchImpl ?? ((u, i) => fetch(u, i));

  async function call(url: string, init: RequestInit & { isWrite?: boolean } = {}) {
    const token = await o.accessToken();
    let res: Response;
    try {
      res = await fetchImpl(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) } });
    } catch {
      throw new ProviderError('TRANSIENT');
    }
    if (!res.ok) throw await failureFor(res, init.isWrite ?? false);
    return res;
  }
  const json = async <T>(url: string, init?: RequestInit & { isWrite?: boolean }) => (await (await call(url, init)).json()) as T;
  const post = (url: string, body: unknown, isWrite = false) =>
    json<Record<string, unknown>>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), isWrite });

  // ponytail: first page only (pageSize 1000); a folder here holds at most 12 months or a few years.
  async function list(q: string) {
    const u = new URL(DRIVE);
    u.searchParams.set('q', q);
    u.searchParams.set('fields', 'files(id,name,mimeType)');
    u.searchParams.set('pageSize', '1000');
    return (await json<{ files?: { id: string; name: string; mimeType: string }[] }>(u.toString())).files ?? [];
  }
  const find = async (parent: string, name: string, mimeType?: string) =>
    (await list(`name = ${quote(name)} and ${quote(parent)} in parents${mimeType ? ` and mimeType = ${quote(mimeType)}` : ''} and trashed = false`))[0]?.id;
  const create = async (parent: string, name: string, mimeType: string) =>
    String((await post(`${DRIVE}?fields=id`, { name, mimeType, parents: [parent] })).id);
  async function ensure(parent: string, name: string, mimeType: string) {
    const existing = await find(parent, name, mimeType);
    return existing ? { id: existing, created: false } : { id: await create(parent, name, mimeType), created: true };
  }

  return {
    async readDocument(id) {
      type Ranges = { namedRanges?: { ranges?: { startIndex?: number; endIndex: number }[] }[] };
      const d = await json<{ revisionId: string; body: DocsBody; namedRanges?: Record<string, Ranges> }>(
        `${DOCS}/${encodeURIComponent(id)}?fields=${encodeURIComponent('revisionId,body,namedRanges')}`,
      );
      // Docs lists, per name, every range that has it; a range that starts at the very beginning leaves startIndex out.
      const namedRangeSpans = Object.fromEntries(
        Object.entries(d.namedRanges ?? {}).map(([name, v]) => [name, (v.namedRanges ?? []).flatMap((r) => r.ranges ?? []).map((r) => ({ startIndex: r.startIndex ?? 0, endIndex: r.endIndex }))]),
      );
      return { revisionId: d.revisionId, body: d.body, namedRanges: Object.keys(d.namedRanges ?? {}), namedRangeSpans };
    },

    async applyInsert(id, requiredRevisionId, plan) {
      const r = await post(`${DOCS}/${encodeURIComponent(id)}:batchUpdate`, { requests: insertRequests(plan), writeControl: { requiredRevisionId } }, true);
      return { revisionId: String((r.writeControl as { requiredRevisionId: string }).requiredRevisionId) };
    },

    async getRevisionMetadata(id) {
      const f = await json<{ modifiedTime?: string; lastModifyingUser?: { me?: boolean } }>(
        `${DRIVE}/${encodeURIComponent(id)}?fields=${encodeURIComponent('modifiedTime,lastModifyingUser(me)')}`,
      );
      return { modifiedTime: f.modifiedTime, modifiedByOwner: f.lastModifyingUser?.me ?? null };
    },

    ensureFolder: (parentId, name) => ensure(parentId, name, FOLDER),
    ensureMonthlyDocument: (folderId, title) => ensure(folderId, title, DOCUMENT),

    async listChildren(folderId) {
      const kinds: Record<string, 'folder' | 'document'> = { [FOLDER]: 'folder', [DOCUMENT]: 'document' };
      return (await list(`${quote(folderId)} in parents and trashed = false`))
        .filter((f) => kinds[f.mimeType])
        .map((f) => ({ id: f.id, name: f.name, kind: kinds[f.mimeType]! }));
    },

    async readManifest(rootFolderId) {
      const id = await find(rootFolderId, MANIFEST_NAME);
      if (!id) return null;
      const text = await (await call(`${DRIVE}/${encodeURIComponent(id)}?alt=media`)).text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },

    async writeManifest(rootFolderId, manifest) {
      const id = (await find(rootFolderId, MANIFEST_NAME)) ?? (await create(rootFolderId, MANIFEST_NAME, 'application/json'));
      await call(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=media`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(manifest, null, 2),
      });
    },
  };
}
