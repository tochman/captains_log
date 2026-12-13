import { describe, it, expect, vi } from 'vitest';
import { createDocsStore, insertRequests } from '../../src/google/docs-store';
import { RevisionConflict, ProviderError } from '../../src/errors';
import type { InsertPlan } from '../../src/journal/store';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
type Route = [method: string, pattern: RegExp, status: number, body: unknown];

function mock(routes: Route[]) {
  const calls: { method: string; url: string; body?: string; headers: Headers }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: init.body as string | undefined, headers: new Headers(init.headers) });
    const i = routes.findIndex(([m, p]) => m === method && p.test(url));
    if (i < 0) throw new Error(`unexpected ${method} ${url}`);
    const [, , status, body] = routes.splice(i, 1)[0]!;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  });
  const store = createDocsStore({ accessToken: async () => 'at-fictional', fetchImpl });
  return { store, calls };
}

const plan: InsertPlan = {
  index: 5,
  blocks: [{ kind: 'date', date: '2026-12-11', chip }, { kind: 'blank' }, { kind: 'text', text: 'Hej.' }, { kind: 'blank' }],
  operationRange: { name: 'cl-op-abc', fromBlock: 2, toBlock: 4 },
};

describe('Docs store contract (mocked Google HTTP)', () => {
  it('builds one atomic batch: blocks in order, chip with markerChip properties, normal style, named range', () => {
    const r = insertRequests(plan);
    expect(r.slice(0, 5)).toEqual([
      { insertText: { location: { index: 5 }, text: '\n' } },
      { insertText: { location: { index: 5 }, text: 'Hej.\n' } },
      { insertText: { location: { index: 5 }, text: '\n' } },
      { insertText: { location: { index: 5 }, text: '\n' } },
      { insertDate: { location: { index: 5 }, dateElementProperties: { timestamp: '2026-12-11T12:00:00Z', dateFormat: chip.dateFormat, locale: 'en', timeFormat: 'TIME_FORMAT_DISABLED' } } },
    ]);
    // chip+\n = 2, blank = 1, "Hej.\n" = 5, blank = 1 → 9; the entry starts after the chip and blank (index 8).
    expect(r[5]).toEqual({ updateParagraphStyle: { range: { startIndex: 5, endIndex: 14 }, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
    expect(r[6]).toMatchObject({ updateTextStyle: { range: { startIndex: 5, endIndex: 14 } } });
    expect(r[7]).toEqual({ createNamedRange: { name: 'cl-op-abc', range: { startIndex: 8, endIndex: 14 } } });
  });

  it('appends after the text of the final paragraph without restyling that paragraph (FR-023)', () => {
    const after: InsertPlan = {
      index: 20,
      afterText: true,
      // "\n" ends the existing paragraph, "\n" is the blank separator, then the entry and its blank.
      blocks: [{ kind: 'blank' }, { kind: 'blank' }, { kind: 'text', text: 'Hej.' }, { kind: 'blank' }],
      operationRange: { name: 'cl-op-abc', fromBlock: 2, toBlock: 4 },
    };
    const r = insertRequests(after);
    expect(r.slice(0, 4)).toEqual([
      { insertText: { location: { index: 20 }, text: '\n' } },
      { insertText: { location: { index: 20 }, text: 'Hej.\n' } },
      { insertText: { location: { index: 20 }, text: '\n' } },
      { insertText: { location: { index: 20 }, text: '\n' } },
    ]);
    // 1 + 1 + 5 + 1 = 8 characters inserted; styling starts after the newline that ends the old paragraph.
    expect(r[4]).toMatchObject({ updateParagraphStyle: { range: { startIndex: 21, endIndex: 28 } } });
    expect(r[5]).toMatchObject({ updateTextStyle: { range: { startIndex: 21, endIndex: 28 } } });
    expect(r[6]).toEqual({ createNamedRange: { name: 'cl-op-abc', range: { startIndex: 22, endIndex: 28 } } });
  });

  it('sends writeControl.requiredRevisionId and returns the new revision', async () => {
    const { store, calls } = mock([['POST', /documents\/d1:batchUpdate$/, 200, { writeControl: { requiredRevisionId: 'rev-2' } }]]);
    expect(await store.applyInsert('d1', 'rev-1', plan)).toEqual({ revisionId: 'rev-2' });
    const body = JSON.parse(calls[0]!.body!);
    expect(body.writeControl).toEqual({ requiredRevisionId: 'rev-1' });
    expect(body.requests).toEqual(insertRequests(plan));
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer at-fictional');
  });

  it('reads revision, body and named ranges with where they are', async () => {
    const { store, calls } = mock([
      ['GET', /documents\/d1\?/, 200, { revisionId: 'r', body: { content: [] }, namedRanges: { 'cl-op-x': { namedRanges: [{ ranges: [{ startIndex: 4, endIndex: 9 }, { endIndex: 2 }] }] }, 'cl-op-y': {} } }],
    ]);
    expect(await store.readDocument('d1')).toEqual({
      revisionId: 'r',
      body: { content: [] },
      namedRanges: ['cl-op-x', 'cl-op-y'],
      // A range at the very start has no startIndex in Docs' answer; a name with no ranges has none.
      namedRangeSpans: { 'cl-op-x': [{ startIndex: 4, endIndex: 9 }, { startIndex: 0, endIndex: 2 }], 'cl-op-y': [] },
    });
    expect(decodeURIComponent(calls[0]!.url)).toContain('fields=revisionId,body,namedRanges');
  });

  it.each([
    [400, { error: { status: 'INVALID_ARGUMENT' } }, RevisionConflict],
    [401, {}, 'AUTH_REVOKED'],
    [403, { error: { status: 'PERMISSION_DENIED' } }, 'PERMISSION_DENIED'],
    [403, { error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 'TRANSIENT'],
    [404, {}, 'PERMISSION_DENIED'],
    [429, {}, 'TRANSIENT'],
    [503, {}, 'TRANSIENT'],
    [409, {}, 'UNKNOWN'],
  ])('maps a batchUpdate %i to %s without leaking the body', async (status, body, expected) => {
    const { store } = mock([['POST', /batchUpdate/, status, { ...body, secret: 'SYNTHETIC-BODY' }]]);
    const err = await store.applyInsert('d1', 'rev-1', plan).catch((e) => e);
    if (typeof expected === 'string') expect(err).toMatchObject({ kind: expected });
    else expect(err).toBeInstanceOf(expected);
    expect(String(err.message)).not.toContain('SYNTHETIC');
  });

  it('a 400 outside batchUpdate is UNKNOWN, and network failures are TRANSIENT', async () => {
    const { store } = mock([['GET', /documents/, 400, {}]]);
    await expect(store.readDocument('d1')).rejects.toMatchObject({ kind: 'UNKNOWN' });
    const offline = createDocsStore({ accessToken: async () => 'x', fetchImpl: async () => Promise.reject(new Error('offline')) });
    await expect(offline.readDocument('d1')).rejects.toMatchObject({ kind: 'TRANSIENT' });
  });

  it('passes through a revoked Google connection', async () => {
    const store = createDocsStore({ accessToken: async () => Promise.reject(new ProviderError('AUTH_REVOKED')), fetchImpl: vi.fn() });
    await expect(store.readDocument('d1')).rejects.toMatchObject({ kind: 'AUTH_REVOKED' });
  });
});

describe('Drive contract', () => {
  it('ensureFolder finds by name in the parent, or creates it', async () => {
    const { store, calls } = mock([
      ['GET', /drive\/v3\/files\?/, 200, { files: [{ id: 'f-1' }] }],
      ['GET', /drive\/v3\/files\?/, 200, { files: [] }],
      ['POST', /drive\/v3\/files\?/, 200, { id: 'f-2' }],
    ]);
    expect(await store.ensureFolder('root', "Captain's Log")).toEqual({ id: 'f-1', created: false });
    const q = new URL(calls[0]!.url).searchParams.get('q');
    expect(q).toBe("name = 'Captain\\'s Log' and 'root' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
    expect(await store.ensureFolder('root', '2026')).toEqual({ id: 'f-2', created: true });
    expect(JSON.parse(calls[2]!.body!)).toEqual({ name: '2026', mimeType: 'application/vnd.google-apps.folder', parents: ['root'] });
  });

  it('ensureMonthlyDocument creates a Google Doc in the year folder', async () => {
    const { store, calls } = mock([
      ['GET', /drive\/v3\/files\?/, 200, { files: [] }],
      ['POST', /drive\/v3\/files\?/, 200, { id: 'doc-1' }],
    ]);
    expect(await store.ensureMonthlyDocument('f-26', '2026-12 December')).toEqual({ id: 'doc-1', created: true });
    expect(JSON.parse(calls[1]!.body!)).toMatchObject({ mimeType: 'application/vnd.google-apps.document', parents: ['f-26'] });
  });

  it('lists folders and documents only', async () => {
    const { store } = mock([
      ['GET', /drive\/v3\/files\?/, 200, { files: [
        { id: 'a', name: '2026', mimeType: 'application/vnd.google-apps.folder' },
        { id: 'b', name: '2026-12 December', mimeType: 'application/vnd.google-apps.document' },
        { id: 'c', name: 'captains-log-manifest.json', mimeType: 'application/json' },
      ] }],
    ]);
    expect(await store.listChildren('root-1')).toEqual([
      { id: 'a', name: '2026', kind: 'folder' },
      { id: 'b', name: '2026-12 December', kind: 'document' },
    ]);
  });

  it('reads the manifest as JSON, as raw text when malformed, or null when missing', async () => {
    const { store } = mock([
      ['GET', /drive\/v3\/files\?/, 200, { files: [{ id: 'm1' }] }],
      ['GET', /files\/m1\?alt=media/, 200, '{"schemaVersion":1}'],
      ['GET', /drive\/v3\/files\?/, 200, { files: [{ id: 'm1' }] }],
      ['GET', /files\/m1\?alt=media/, 200, '{ broken'],
      ['GET', /drive\/v3\/files\?/, 200, { files: [] }],
    ]);
    expect(await store.readManifest('root-1')).toEqual({ schemaVersion: 1 });
    expect(await store.readManifest('root-1')).toBe('{ broken');
    expect(await store.readManifest('root-1')).toBeNull();
  });

  it('writes the manifest as UTF-8 JSON, creating the file once', async () => {
    const { store, calls } = mock([
      ['GET', /drive\/v3\/files\?/, 200, { files: [] }],
      ['POST', /drive\/v3\/files\?/, 200, { id: 'm1' }],
      ['PATCH', /upload\/drive\/v3\/files\/m1\?uploadType=media/, 200, {}],
      ['GET', /drive\/v3\/files\?/, 200, { files: [{ id: 'm1' }] }],
      ['PATCH', /upload\/drive\/v3\/files\/m1\?uploadType=media/, 200, {}],
    ]);
    await store.writeManifest('root-1', { schemaVersion: 1 });
    expect(JSON.parse(calls[1]!.body!)).toEqual({ name: 'captains-log-manifest.json', mimeType: 'application/json', parents: ['root-1'] });
    expect(calls[2]!.headers.get('content-type')).toBe('application/json; charset=UTF-8');
    expect(JSON.parse(calls[2]!.body!)).toEqual({ schemaVersion: 1 });
    await store.writeManifest('root-1', { schemaVersion: 1 });
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('reports revision metadata including whether the owner made the last change', async () => {
    const { store } = mock([
      ['GET', /files\/d1\?/, 200, { modifiedTime: '2026-12-11T09:00:00Z', lastModifyingUser: { me: false } }],
      ['GET', /files\/d1\?/, 200, {}],
    ]);
    expect(await store.getRevisionMetadata('d1')).toEqual({ modifiedTime: '2026-12-11T09:00:00Z', modifiedByOwner: false });
    expect(await store.getRevisionMetadata('d1')).toEqual({ modifiedTime: undefined, modifiedByOwner: null });
  });
});

describe('T092 recorded Google response (real documents.get after insertRequests)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const recorded = require('../fixtures/google/t092-readback.json');
  const plan092: InsertPlan = {
    index: 1,
    blocks: [{ kind: 'date', date: '2026-12-11', chip }, { kind: 'blank' }, { kind: 'text', text: 'Fictional T092 test entry.' }, { kind: 'blank' }],
    operationRange: { name: 'cl-op-t092', fromBlock: 2, toBlock: 4 },
  };

  it('Google laid the blocks out exactly as planned and parses back as a chip marker', async () => {
    const { blocksFromBody } = await import('../../src/journal/docs-model');
    const { parseStructure } = await import('../../src/journal/structure');
    expect(blocksFromBody(recorded.body)).toEqual([{ kind: 'date', date: '2026-12-11', chip }, { kind: 'blank' }, { kind: 'text', text: 'Fictional T092 test entry.' }, { kind: 'blank' }]);
    expect(parseStructure(recorded.body).markers.map((m) => m.date)).toEqual(['2026-12-11']);
  });

  it('the named range Google stored is the one createNamedRange asked for, and reconcile sees it', async () => {
    const asked = (insertRequests(plan092).at(-1) as { createNamedRange: { range: object } }).createNamedRange.range;
    expect(recorded.namedRanges['cl-op-t092'].namedRanges[0].ranges[0]).toEqual(asked);
    const { store } = mock([['GET', /documents\/d1\?/, 200, { revisionId: 'r', ...recorded }]]);
    expect((await store.readDocument('d1')).namedRanges).toEqual(['cl-op-t092']);
  });

  it('reading back what Google really returned confirms the entry, and does not when the text or the day is not as asked', async () => {
    const { verifyEntry } = await import('../../src/journal/verify-entry');
    const { store } = mock([['GET', /documents\/d1\?/, 200, { revisionId: 'r', ...recorded }]]);
    const doc = await store.readDocument('d1');
    expect(doc.namedRangeSpans['cl-op-t092']).toEqual([{ startIndex: 4, endIndex: 32 }]);
    const ask = { operationId: 't092', saveDate: '2026-12-11', text: 'Fictional T092 test entry.' };
    expect(verifyEntry(doc, ask)).toEqual({ ok: true });
    expect(verifyEntry(doc, { ...ask, text: 'Some other fictional text.' })).toEqual({ ok: false, reason: 'TEXT_DIFFERS' });
    expect(verifyEntry(doc, { ...ask, saveDate: '2026-12-10' })).toEqual({ ok: false, reason: 'WRONG_DAY' });
    expect(verifyEntry(doc, { ...ask, operationId: 'other' })).toEqual({ ok: false, reason: 'RANGE_MISSING' });
  });
});
