import { describe, it, expect } from 'vitest';
import { JournalIndex, ErrorBody } from '@captains-log/shared';
import { buildTestServer } from '../helpers/test-server';
import { ProviderError } from '../../src/errors';
import { loadManifest, saveManifest, withMonth } from '../../src/journal/manifest';
import { monthlyDocumentTitle } from '../../src/journal/target';
import { bodyFromBlocks } from '../../src/journal/docs-model';
import { capturedLog } from '../setup/log-leak';

type Server = Awaited<ReturnType<typeof buildTestServer>>;
const get = (s: Server, cookie: string | null = s.cookie) => s.app.inject({ method: 'GET', url: '/api/journal/index', headers: cookie ? { cookie } : {} });

/** A month document recorded in the manifest, the way the app or the archive import leaves it. */
async function addMonth(s: Server, year: number, month: number) {
  const mm = String(month).padStart(2, '0');
  const folder = (await s.journal.ensureFolder(s.rootFolderId, String(year))).id;
  const doc = (await s.journal.ensureMonthlyDocument(folder, monthlyDocumentTitle(`${year}-${mm}-01`))).id;
  const m = await loadManifest(s.journal, s.rootFolderId);
  await saveManifest(s.journal, s.rootFolderId, withMonth(m, { year, folderId: folder, month, documentId: doc, revisionId: null }));
  return doc;
}

describe('GET /api/journal/index (spec 005; FR-J01 to FR-J10)', () => {
  it('lists the journal by year and month, newest first, with a link to each available document and the current month marked', async () => {
    const s = await buildTestServer({ now: '2026-12-11T10:00:00Z' });
    const docs = new Map<string, string>();
    for (const [y, m] of [[2024, 3], [2026, 9], [2025, 11], [2026, 12], [2024, 12]] as const) docs.set(`${y}-${m}`, await addMonth(s, y, m));

    const res = await get(s);
    expect(res.statusCode).toBe(200);
    const index = JournalIndex.parse(res.json());
    expect(index.years.map((y) => [y.year, y.months.map((x) => x.month)])).toEqual([[2026, [12, 9]], [2025, [11]], [2024, [12, 3]]]);
    expect(index.years[0]!.months[0]).toEqual({ month: 12, available: true, current: true, url: `https://docs.google.com/document/d/${docs.get('2026-12')}/edit` });
    expect(index.years.flatMap((y) => y.months).filter((x) => x.current)).toHaveLength(1);
  });

  it('uses the journal\'s time zone, not UTC, to decide which month is current', async () => {
    const s = await buildTestServer({ now: '2026-11-30T23:30:00Z' }); // already 1 December in Stockholm
    await addMonth(s, 2026, 11);
    await addMonth(s, 2026, 12);
    const months = JournalIndex.parse((await get(s)).json()).years[0]!.months;
    expect(months.find((m) => m.current)!.month).toBe(12);
  });

  it('shows a deleted document as unavailable, with no link, and leaves the other months alone', async () => {
    const s = await buildTestServer();
    await addMonth(s, 2026, 9);
    const gone = await addMonth(s, 2026, 10);
    s.journal.deleteDocument(gone);
    const [oct, sep] = JournalIndex.parse((await get(s)).json()).years[0]!.months;
    expect(oct).toEqual({ month: 10, available: false, current: false });
    expect(sep).toMatchObject({ month: 9, available: true });
    expect(sep!.url).toBeDefined();
  });

  it('is empty, not an error, for a journal with no documents yet', async () => {
    const s = await buildTestServer();
    expect((await get(s)).json()).toEqual({ years: [] });
  });

  it('is read-only: no document and no manifest is written', async () => {
    const s = await buildTestServer();
    const doc = await addMonth(s, 2026, 12);
    const manifest = JSON.stringify(await s.journal.readManifest(s.rootFolderId));
    const writes = s.journal.writeCount(doc);
    await get(s);
    await get(s);
    expect(s.journal.writeCount(doc)).toBe(writes);
    expect(JSON.stringify(await s.journal.readManifest(s.rootFolderId))).toBe(manifest);
  });

  it('carries no entry text, names or separate ids: only years, months, two flags and a link; and logs nothing about it', async () => {
    const s = await buildTestServer();
    const doc = await addMonth(s, 2026, 12);
    s.journal.ownerWrite(doc, bodyFromBlocks([{ kind: 'text', text: 'Fictional private sentence.' }]));
    const res = await get(s);
    expect(res.body).not.toMatch(/fictional|private|December|folder|revision/i);
    const month = JournalIndex.parse(res.json()).years[0]!.months[0]!;
    expect(Object.keys(month).sort()).toEqual(['available', 'current', 'month', 'url']);
    expect(res.body.split(doc).length - 1).toBe(1); // the id appears once, inside the link
  });

  it('never creates or changes a month, a year folder or a document; a missing manifest is rebuilt from the folders, as for every other screen (FR-J10)', async () => {
    const s = await buildTestServer();
    const doc = await addMonth(s, 2026, 12);
    const folders = (await s.journal.listChildren(s.rootFolderId)).map((c) => c.id).sort();
    const writes = s.journal.writeCount(doc);
    s.journal.deleteManifest(s.rootFolderId);
    const index = JournalIndex.parse((await get(s)).json());
    expect(index.years[0]!.months[0]).toMatchObject({ month: 12, available: true }); // found again by its folder, nothing lost
    expect((await s.journal.listChildren(s.rootFolderId)).map((c) => c.id).sort()).toEqual(folders);
    expect(s.journal.writeCount(doc)).toBe(writes);
  });

  it('logs nothing about the index: not the document id and not the link', async () => {
    const s = await buildTestServer();
    const doc = await addMonth(s, 2026, 12);
    capturedLog.length = 0;
    await get(s);
    const logged = capturedLog.join('\n');
    expect(logged).not.toContain(doc);
    expect(logged).not.toMatch(/docs\.google\.com/);
  });

  // Spec 005 convergence (2026-12-13)
  it('rebuilds a manifest that cannot be read, as for a missing one, and writes nothing else', async () => {
    const s = await buildTestServer();
    const doc = await addMonth(s, 2026, 12);
    const writes = s.journal.writeCount(doc);
    const folders = (await s.journal.listChildren(s.rootFolderId)).map((c) => c.id).sort();
    s.journal.seedManifestRaw(s.rootFolderId, '{ this is not json');
    const res = await get(s);
    expect(res.statusCode).toBe(200);
    expect(JournalIndex.parse(res.json()).years[0]!.months[0]).toMatchObject({ month: 12, available: true });
    expect(s.journal.writeCount(doc)).toBe(writes);
    expect((await s.journal.listChildren(s.rootFolderId)).map((c) => c.id).sort()).toEqual(folders);
  });

  it('shows every month of a year folder that has been deleted as unavailable, and still answers', async () => {
    const s = await buildTestServer();
    await addMonth(s, 2026, 12);
    await addMonth(s, 2026, 11);
    const keep = await addMonth(s, 2025, 3);
    const manifest = await loadManifest(s.journal, s.rootFolderId);
    s.journal.deleteFolder(manifest.years.find((y) => y.year === 2026)!.folderId);
    const res = await get(s);
    expect(res.statusCode).toBe(200);
    const years = JournalIndex.parse(res.json()).years;
    expect(years.find((y) => y.year === 2026)!.months).toEqual([{ month: 12, available: false, current: true }, { month: 11, available: false, current: false }]); // still the current month, but there is nothing to open
    expect(years.find((y) => y.year === 2025)!.months[0]).toMatchObject({ month: 3, available: true });
    expect(keep).toBeTruthy();
  });

  it('needs the owner\'s session', async () => {
    const s = await buildTestServer();
    expect((await get(s, null)).statusCode).toBe(401);
    expect((await get(s, 'cl_session=not-a-session')).statusCode).toBe(401);
  });

  describe('when it cannot be built (FR-J08)', () => {
    it('says Google must be reconnected when it is not connected', async () => {
      const s = await buildTestServer({ connected: false });
      const res = await get(s);
      expect(res.statusCode).toBe(409);
      expect(ErrorBody.parse(res.json()).error).toMatchObject({ code: 'AUTH_REVOKED', action: 'RECONNECT_GOOGLE' });
    });

    it('says so, and offers to try again, for a temporary failure', async () => {
      const s = await buildTestServer();
      await addMonth(s, 2026, 12);
      s.journal.listChildren = async () => {
        throw new ProviderError('TRANSIENT');
      };
      const res = await get(s);
      expect(res.statusCode).toBe(503);
      const { error } = ErrorBody.parse(res.json());
      expect(error).toMatchObject({ code: 'TRANSIENT', action: 'RETRY' });
      expect(error.message).toMatch(/try again/i);
    });

    it('asks to try later when Google\'s limit is reached', async () => {
      const s = await buildTestServer();
      await addMonth(s, 2026, 12);
      s.journal.listChildren = async () => {
        throw new ProviderError('QUOTA_EXHAUSTED');
      };
      const res = await get(s);
      expect(res.statusCode).toBe(503);
      expect(ErrorBody.parse(res.json()).error).toMatchObject({ code: 'QUOTA_EXHAUSTED', action: 'RETRY_LATER' });
    });

    it('treats a lost permission as a reason to reconnect', async () => {
      const s = await buildTestServer();
      await addMonth(s, 2026, 12);
      s.journal.listChildren = async () => {
        throw new ProviderError('PERMISSION_DENIED');
      };
      const res = await get(s);
      expect(res.statusCode).toBe(409);
      expect(ErrorBody.parse(res.json()).error).toMatchObject({ code: 'PERMISSION_DENIED', action: 'RECONNECT_GOOGLE' });
    });

    it('never passes anything from the store through to the app', async () => {
      const s = await buildTestServer();
      await addMonth(s, 2026, 12);
      s.journal.listChildren = async () => {
        throw new Error('FICTIONAL provider detail with a document name');
      };
      const res = await get(s);
      expect(res.statusCode).toBe(500);
      expect(res.body).not.toMatch(/fictional|provider detail/i);
      expect(ErrorBody.parse(res.json()).error.code).toBe('INTERNAL');
    });
  });
});
