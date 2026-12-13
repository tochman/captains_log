import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { capturedLog } from '../setup/log-leak';
import { loadManifest } from '../../src/journal/manifest';
import { blocksFromBody } from '../../src/journal/docs-model';
import { resolveTarget } from '../../src/journal/target';

// The test server's clock is 2026-12-11 10:00 UTC: the journal's today is 11 December 2026 (Europe/Stockholm).
const ID = (n: number) => `c1c1c1c1-c1c1-4c1c-8c1c-${String(n).padStart(12, '0')}`;
type S = Awaited<ReturnType<typeof buildTestServer>>;
const url = (documentId: string) => `https://docs.google.com/document/d/${documentId}/edit`;

const record = async (s: S, id: string, speech: string) => {
  await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from(speech) });
  await s.pipeline.drain();
};
const approve = async (s: S, id: string, text: string, journalDate?: string) => {
  const r = await s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text, ...(journalDate ? { journalDate } : {}) } });
  await s.pipeline.drain();
  return r;
};
const status = async (s: S, id: string) => (await s.app.inject({ method: 'GET', url: `/api/items/${id}`, headers: { cookie: s.cookie } })).json();

describe('what the owner is told after approving (owner report 2026-12-13: "saved", and the text was nowhere)', () => {
  it('says which day the entry was saved under and links the month\'s document, once it is saved', async () => {
    const s = await buildTestServer();
    await record(s, ID(1), 'We walked by the fictional lake.');
    await approve(s, ID(1), 'We walked by the fictional lake.');
    const { documentId } = await resolveTarget(s.journal, s.rootFolderId, '2026-12-11');
    expect(await status(s, ID(1))).toMatchObject({ stage: 'SAVED', lastFailure: null, savedUnder: { date: '2026-12-11', documentUrl: url(documentId) } });
  });

  it('says the date it was saved under for a past date, and links that month\'s document, not the current one', async () => {
    const s = await buildTestServer();
    await record(s, ID(10), 'We walked by the fictional lake.'); // the journal's current month exists first
    await approve(s, ID(10), 'We walked by the fictional lake.');
    await record(s, ID(2), 'Create a journal entry for 29 March 2026. We walked by the fictional lake.');
    await approve(s, ID(2), 'We walked by the fictional lake.', '2026-03-29');
    const march = await resolveTarget(s.journal, s.rootFolderId, '2026-03-01');
    const current = (await loadManifest(s.journal, s.rootFolderId)).activeDocumentId;
    expect(march.documentId).not.toBe(current);
    expect(await status(s, ID(2))).toMatchObject({ stage: 'SAVED', savedUnder: { date: '2026-03-29', documentUrl: url(march.documentId) } });
  });

  it('says nothing about where until it is saved', async () => {
    const s = await buildTestServer();
    await record(s, ID(3), 'We walked by the fictional lake.');
    expect((await status(s, ID(3))).savedUnder).toBeUndefined();
  });

  it('adds to a day that already has an entry, under that day, and says so', async () => {
    const s = await buildTestServer();
    await record(s, ID(4), 'Create a journal entry for 29 March 2026. First fictional entry.');
    await approve(s, ID(4), 'First fictional entry.', '2026-03-29');
    await record(s, ID(5), 'Create a journal entry for 29 March 2026. Second fictional entry.');
    await approve(s, ID(5), 'Second fictional entry.', '2026-03-29');
    const { documentId } = await resolveTarget(s.journal, s.rootFolderId, '2026-03-01');
    const blocks = blocksFromBody((await s.journal.readDocument(documentId)).body);
    expect(blocks.filter((b) => b.kind === 'date')).toHaveLength(1); // one heading for the day, not two
    expect(blocks.filter((b) => b.kind === 'text').map((b) => (b as { text: string }).text)).toEqual(['First fictional entry.', 'Second fictional entry.']);
    expect(await status(s, ID(5))).toMatchObject({ stage: 'SAVED', savedUnder: { date: '2026-03-29' } });
  });
});

describe('an entry is not "saved" unless it can be found in the document afterwards', () => {
  it('keeps it waiting, with the document to be checked, when Google said yes but nothing was written', async () => {
    const s = await buildTestServer({ faults: ['docs:drops-write'] });
    await record(s, ID(6), 'We walked by the fictional lake.');
    await approve(s, ID(6), 'We walked by the fictional lake.');
    const st = await status(s, ID(6));
    expect(st).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS', action: 'REVIEW_DOCUMENT' });
    expect(st.savedUnder).toBeUndefined();
    const list = (await s.app.inject({ method: 'GET', url: '/api/items', headers: { cookie: s.cookie } })).json();
    expect(list.map((i: { id: string }) => i.id)).toContain(ID(6)); // it shows in Pending: nothing is silently lost
  });

  it('keeps it waiting when it landed under a different day', async () => {
    const s = await buildTestServer({ faults: ['docs:wrong-day'] });
    await record(s, ID(7), 'We walked by the fictional lake.');
    await approve(s, ID(7), 'We walked by the fictional lake.');
    expect(await status(s, ID(7))).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS' });
  });

  it('logs the reason as a code, never any of the text', async () => {
    const s = await buildTestServer({ faults: ['docs:drops-write'] });
    await record(s, ID(8), 'A private fictional sentence.');
    await approve(s, ID(8), 'A private fictional sentence.');
    const stages = capturedLog.map((l) => JSON.parse(l)).filter((l) => l.event === 'stage' && l.stage === 'AWAITING_SAVE');
    expect(stages.at(-1)).toMatchObject({ code: 'SAVE_NOT_CONFIRMED_RANGE_MISSING' });
    expect(capturedLog.join('\n')).not.toMatch(/private fictional/i);
  });

  it('can be retried, writes the entry once, and is then saved and said to be', async () => {
    const s = await buildTestServer({ faults: ['docs:drops-write'] });
    await record(s, ID(9), 'We walked by the fictional lake.');
    await approve(s, ID(9), 'We walked by the fictional lake.');
    const r = await s.app.inject({ method: 'POST', url: `/api/items/${ID(9)}/retry`, headers: { cookie: s.cookie } });
    expect(r.statusCode).toBeLessThan(300);
    await s.pipeline.drain();
    expect(await status(s, ID(9))).toMatchObject({ stage: 'SAVED', lastFailure: null });
    const { documentId } = await resolveTarget(s.journal, s.rootFolderId, '2026-12-11');
    expect(blocksFromBody((await s.journal.readDocument(documentId)).body).filter((b) => b.kind === 'text')).toHaveLength(1);
  });
});
