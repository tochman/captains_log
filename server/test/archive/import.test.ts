import { describe, it, expect } from 'vitest';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { bootstrapJournal } from '../../src/journal/bootstrap';
import { loadManifest } from '../../src/journal/manifest';
import { blocksFromBody, bodyFromBlocks } from '../../src/journal/docs-model';
import { readArchive } from '../../src/archive/read-archive';
import { planMonths } from '../../src/archive/plan';
import { importMonths, undoMonth } from '../../src/archive/import';
import { body, para, marker, blank, lists } from '../helpers/archive';
import { simWriter } from '../helpers/sim-writer';
import { saveEntry } from '../../src/journal/save';
import { saveManifest } from '../../src/journal/manifest';
import { newTrust } from '../helpers/trust';
import { ProviderError } from '../../src/errors';

// A fictional archive: three months, newest day first.
const archive = () =>
  planMonths(
    readArchive(
      body([
        para('Fictional introduction.'),
        marker('2026-09-03'), blank(), para('September third.'), blank(),
        marker('2026-09-02'), para('September second.'),
        marker('2026-09-01'), para('September first, one.'), blank(), para('September first, two.'),
        marker('2026-08-15'), para('Mid August.'),
        marker('2026-07-31'), para('End of July.'), marker('2026-07-30'), para('Before that.'),
      ]),
      lists,
    ),
  );

async function setup(o: { failOnBatch?: number; corrupt?: boolean } = {}) {
  const store = createFakeJournalStore();
  const { rootFolderId } = await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const writer = simWriter(store, o);
  const log: string[] = [];
  const deps = { store, writer, rootFolderId, now: () => new Date('2026-12-12T10:00:00Z'), log: (l: string) => void log.push(l) };
  return { store, writer, rootFolderId, deps, log };
}
const dates = (store: ReturnType<typeof createFakeJournalStore>, id: string) => store.readDocument(id).then((d) => blocksFromBody(d.body).flatMap((b) => (b.kind === 'date' ? [b.date] : [])));

describe('importing the months (FR-A04, FR-A09, FR-A10, FR-A12)', () => {
  it('creates the year folder and a monthly document for each month, and records them with the revision just written', async () => {
    const s = await setup();
    const result = await importMonths(s.deps, archive(), {});
    expect(result.aborted).toBeNull();
    expect(result.months.map((m) => [m.title, m.status])).toEqual([['2026-07 July', 'created'], ['2026-08 August', 'created'], ['2026-09 September', 'created']]);

    const folders = (await s.store.listChildren(s.rootFolderId)).filter((c) => c.kind === 'folder');
    expect(folders.map((f) => f.name)).toEqual(['2026']);
    const docs = await s.store.listChildren(folders[0]!.id);
    expect(docs.map((d) => d.name).sort()).toEqual(['2026-07 July', '2026-08 August', '2026-09 September']);

    const manifest = await loadManifest(s.store, s.rootFolderId);
    expect(manifest.years[0]!.months.map((m) => m.month)).toEqual([7, 8, 9]);
    for (const m of manifest.years[0]!.months) expect(m.lastTrustedRevisionId).toBe(s.store.peekRevision(m.documentId));
    expect(manifest.activeDocumentId).toBeNull(); // the import never moves the app's pointer
    const september = manifest.years[0]!.months[2]!.documentId;
    expect(await dates(s.store, september)).toEqual(['2026-09-03', '2026-09-02', '2026-09-01']);
  });

  it('leaves a month the app already has completely alone', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), { only: ['2026-07'] });
    const before = s.writer.calls.length;
    const second = await importMonths(s.deps, archive(), {});
    expect(second.months.map((m) => [m.title, m.status])).toEqual([['2026-07 July', 'skipped'], ['2026-08 August', 'created'], ['2026-09 September', 'created']]);
    expect(s.writer.calls.length).toBeGreaterThan(before);
    expect(s.writer.calls.filter((c) => c.id === (s.writer.calls[0]!.id)).length).toBe(1); // July was written once, by the first run
  });

  it('is safe to run again: the second run creates and writes nothing', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const written = s.writer.calls.length;
    const children = (await s.store.listChildren(s.rootFolderId)).length;
    const again = await importMonths(s.deps, archive(), {});
    expect(again.months.every((m) => m.status === 'skipped')).toBe(true);
    expect(s.writer.calls.length).toBe(written);
    expect((await s.store.listChildren(s.rootFolderId)).length).toBe(children);
  });

  it('only does the months it is asked for', async () => {
    const s = await setup();
    const r = await importMonths(s.deps, archive(), { only: ['2026-08'] });
    expect(r.months.map((m) => [m.title, m.status])).toEqual([['2026-08 August', 'created']]);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([8]);
  });

  it('adopts a document made by an earlier, interrupted run if it already matches, without writing to it', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), { only: ['2026-08'] });
    // The run stopped before recording it: take it out of the manifest again.
    const manifest = await loadManifest(s.store, s.rootFolderId);
    await s.store.writeManifest(s.rootFolderId, { ...manifest, years: [{ ...manifest.years[0]!, months: [] }], activeDocumentId: null });
    const written = s.writer.calls.length;
    const r = await importMonths(s.deps, archive(), { only: ['2026-08'] });
    expect(r.months[0]!.status).toBe('adopted');
    expect(s.writer.calls.length).toBe(written);
    const adopted = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months;
    expect(adopted.map((m) => m.month)).toEqual([8]);
    // Found by name, not written by this run: the app verifies it before its first save (spec 001 FR-040).
    expect(adopted[0]!.lastTrustedRevisionId).toBeNull();
  });

  it('fills in a document that was made and left empty, and never makes a second one for the month', async () => {
    const s = await setup();
    const folder = (await s.store.ensureFolder(s.rootFolderId, '2026')).id;
    const empty = (await s.store.ensureMonthlyDocument(folder, '2026-08 August')).id;
    const r = await importMonths(s.deps, archive(), { only: ['2026-08'] });
    expect(r.months[0]!.status).toBe('completed');
    expect((await s.store.listChildren(folder)).filter((c) => c.name === '2026-08 August')).toHaveLength(1);
    expect(await dates(s.store, empty)).toEqual(['2026-08-15']);
    // This run wrote it, so the revision it left is the trusted one.
    const entry = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months[0]!;
    expect(entry.lastTrustedRevisionId).toBe(s.store.peekRevision(empty));
  });

  it('stops for the owner when a document of that name holds something else, and touches nothing', async () => {
    const s = await setup();
    const folder = (await s.store.ensureFolder(s.rootFolderId, '2026')).id;
    const other = (await s.store.ensureMonthlyDocument(folder, '2026-08 August')).id;
    s.store.ownerWrite(other, bodyFromBlocks([{ kind: 'date', date: '2026-08-01', chip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' } }, { kind: 'blank' }, { kind: 'text', text: 'Written by hand.' }]));
    const r = await importMonths(s.deps, archive(), {});
    expect(r.aborted).toMatch(/2026-08 August/);
    expect(r.months.map((m) => m.status)).toEqual(['created', 'failed', 'not-attempted']);
    expect(s.writer.trashed).toEqual([]); // not ours to throw away
    expect(await dates(s.store, other)).toEqual(['2026-08-01']);
  });

  it('trashes a month it could not finish, records nothing for it, stops, and does the month again on the next run', async () => {
    const s = await setup({ failOnBatch: 2 });
    const r = await importMonths(s.deps, archive(), {});
    expect(r.months.map((m) => m.status)).toEqual(['created', 'failed', 'not-attempted']);
    expect(r.aborted).toMatch(/2026-08 August/);
    expect(s.writer.trashed).toHaveLength(1);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([7]);

    const healthy = simWriter(s.store);
    const again = await importMonths({ ...s.deps, writer: healthy }, archive(), {});
    expect(again.months.map((m) => m.status)).toEqual(['skipped', 'created', 'created']);
  });

  it('checks each month by reading it back, and trashes one that does not match what was planned', async () => {
    const s = await setup({ corrupt: true });
    const r = await importMonths(s.deps, archive(), {});
    expect(r.months[0]!.status).toBe('failed');
    expect(r.months[0]!.reason).toMatch(/does not match/i);
    expect(s.writer.trashed).toHaveLength(1);
    expect((await loadManifest(s.store, s.rootFolderId)).years.flatMap((y) => y.months)).toEqual([]);
  });

  it('says what it is doing without ever quoting an entry', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const log = s.log.join('\n');
    expect(log).toContain('2026-09 September');
    for (const word of ['September third', 'Mid August', 'End of July', 'Fictional introduction']) expect(log).not.toContain(word);
  });
});

describe('undoing one month (so a try-out can be removed)', () => {
  it('trashes the document the import made and takes it out of the manifest', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const r = await undoMonth(s.deps, '2026-08', {});
    expect(r).toEqual({ ok: true });
    expect(s.writer.trashed).toHaveLength(1);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([7, 9]);
  });

  it('refuses when the document has changed since the import, unless forced', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const manifest = await loadManifest(s.store, s.rootFolderId);
    const august = manifest.years[0]!.months.find((m) => m.month === 8)!.documentId;
    s.store.ownerWrite(august, (await s.store.readDocument(august)).body); // someone edited it
    const refused = await undoMonth(s.deps, '2026-08', {});
    expect(refused).toMatchObject({ ok: false });
    expect(s.writer.trashed).toEqual([]);
    expect(await undoMonth(s.deps, '2026-08', { force: true })).toEqual({ ok: true });
  });

  it('says so when that month is not in the manifest', async () => {
    const s = await setup();
    expect(await undoMonth(s.deps, '2026-08', {})).toMatchObject({ ok: false });
  });

  // Spec 004 convergence (2026-12-13): the revision the manifest trusts moves on with every save the app makes, so
  // "the revision is still the trusted one" cannot tell a month the import made from one the app has written to since.
  it('refuses a month the app has saved an entry to since the import, though its revision is the trusted one', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const august = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months.find((m) => m.month === 8)!.documentId;
    await saveEntry(s.store, { rootFolderId: s.rootFolderId, documentId: august, saveDate: '2026-08-16', text: 'Fictional entry saved by the app.', operationId: 'op-app-1', trust: newTrust(), now: () => new Date('2026-12-12T10:00:00Z') });
    const m = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months.find((x) => x.month === 8)!;
    expect(m.lastTrustedRevisionId).toBe(s.store.peekRevision(august)); // nothing looks changed
    const refused = await undoMonth(s.deps, '2026-08', {});
    expect(refused).toMatchObject({ ok: false, reason: expect.stringMatching(/saved by the app/) });
    expect(s.writer.trashed).toEqual([]);
    expect(await undoMonth(s.deps, '2026-08', { force: true })).toEqual({ ok: true });
  });

  it('does not touch the manifest or the document when Google cannot be read right now', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const august = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months.find((m) => m.month === 8)!.documentId;
    const real = s.store.readDocument.bind(s.store);
    s.store.readDocument = async (id) => {
      if (id === august) throw new ProviderError('TRANSIENT');
      return real(id);
    };
    const r = await undoMonth(s.deps, '2026-08', {});
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/could not be read/) });
    expect(s.writer.trashed).toEqual([]);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([7, 8, 9]);
  });

  it('takes a month whose document is already gone out of the manifest, and trashes nothing', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const august = (await loadManifest(s.store, s.rootFolderId)).years[0]!.months.find((m) => m.month === 8)!.documentId;
    s.store.deleteDocument(august);
    expect(await undoMonth(s.deps, '2026-08', {})).toEqual({ ok: true });
    expect(s.writer.trashed).toEqual([]);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([7, 9]);
  });

  it('says so, in its own words, when the month was already in Drive and is not known to be the import\'s', async () => {
    const s = await setup();
    await importMonths(s.deps, archive(), {});
    const manifest = await loadManifest(s.store, s.rootFolderId);
    manifest.years[0]!.months.find((m) => m.month === 8)!.lastTrustedRevisionId = null; // as a manifest rebuilt from the folders has it
    await saveManifest(s.store, s.rootFolderId, manifest);
    const refused = await undoMonth(s.deps, '2026-08', {});
    expect(refused).toMatchObject({ ok: false, reason: expect.stringMatching(/already in Drive/) });
    expect(refused).not.toMatchObject({ reason: expect.stringMatching(/changed since/) });
    expect(await undoMonth(s.deps, '2026-08', { force: true })).toEqual({ ok: true });
  });
});
