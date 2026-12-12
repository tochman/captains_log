import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { loadManifest } from '../../src/journal/manifest';

const A = '51515151-5151-4515-8515-515151515151';
const B = '52525252-5252-4525-8525-525252525252';

async function saveOne(s: Awaited<ReturnType<typeof buildTestServer>>, id: string) {
  await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
  await s.pipeline.drain();
  await s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Fictional entry.' } });
  await s.pipeline.drain();
  return s.pending.get(id)!;
}

describe('US5 unexpected changes (quickstart V10)', () => {
  it('a change by another account pauses saves, is listed neutrally, and resumes after review', async () => {
    const s = await buildTestServer();
    const first = await saveOne(s, A);
    expect(first.stage).toBe('SAVED');
    const doc = first.targetDocumentId!;
    // Someone else edits the document.
    (s.journal as unknown as { simulateExternalEdit(id: string): void }).simulateExternalEdit(doc);
    const writes = s.journal.writeCount(doc);

    expect(await saveOne(s, B)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });
    expect(s.journal.writeCount(doc)).toBe(writes);

    const me = (await s.app.inject({ method: 'GET', url: '/api/me', headers: { cookie: s.cookie } })).json();
    expect(me.attentionCount).toBe(2); // the flag and the paused entry

    const res = await s.app.inject({ method: 'GET', url: '/api/flags', headers: { cookie: s.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([{ documentId: doc, flaggedAt: expect.any(String), modifiedTime: expect.any(String), modifiedByOwner: false, historyMayBeIncomplete: true }]);
    expect(res.body).not.toMatch(/malicious|attack|intruder|Fictional/i);

    const ack = await s.app.inject({ method: 'POST', url: `/api/flags/${doc}/acknowledge`, headers: { cookie: s.cookie } });
    expect(ack.statusCode).toBe(204);
    await s.pipeline.drain();
    expect(s.pending.get(B)!.stage).toBe('SAVED');
    expect((await s.app.inject({ method: 'GET', url: '/api/flags', headers: { cookie: s.cookie } })).json()).toEqual([]);
    const m = await loadManifest(s.journal, s.rootFolderId);
    expect(m.years[0]!.months[0]!.lastTrustedRevisionId).toBe(s.journal.peekRevision(doc));
  });

  it('a failure while recording the review leaves the flag set, so "I\'ve reviewed this" can simply be tried again (FR-041, FR-031)', async () => {
    const s = await buildTestServer();
    const doc = (await saveOne(s, A)).targetDocumentId!;
    (s.journal as unknown as { simulateExternalEdit(id: string): void }).simulateExternalEdit(doc);
    expect(await saveOne(s, B)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });

    const writeManifest = s.journal.writeManifest.bind(s.journal);
    s.journal.writeManifest = async () => {
      throw new Error('Drive unavailable');
    };
    const failed = await s.app.inject({ method: 'POST', url: `/api/flags/${doc}/acknowledge`, headers: { cookie: s.cookie } });
    expect(failed.statusCode).toBe(500);
    const stillThere = await s.app.inject({ method: 'GET', url: '/api/flags', headers: { cookie: s.cookie } });
    expect(stillThere.json()).toHaveLength(1); // not cleared: the owner is not told "nothing to review" next time
    expect(s.pending.get(B)!.stage).toBe('SAVE_NEEDS_ACTION');

    s.journal.writeManifest = writeManifest;
    const again = await s.app.inject({ method: 'POST', url: `/api/flags/${doc}/acknowledge`, headers: { cookie: s.cookie } });
    expect(again.statusCode).toBe(204);
    await s.pipeline.drain();
    expect(s.pending.get(B)!.stage).toBe('SAVED');
  });

  it('a change whose author Google does not report pauses saves too, is worded differently, and resumes after review (FR-041)', async () => {
    const s = await buildTestServer();
    const doc = (await saveOne(s, A)).targetDocumentId!;
    (s.journal as unknown as { simulateEditByUnknown(id: string): void }).simulateEditByUnknown(doc);
    expect(await saveOne(s, B)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });

    const flags = (await s.app.inject({ method: 'GET', url: '/api/flags', headers: { cookie: s.cookie } })).json();
    expect(flags).toEqual([{ documentId: doc, flaggedAt: expect.any(String), modifiedTime: expect.any(String), modifiedByOwner: null, historyMayBeIncomplete: true }]);

    expect((await s.app.inject({ method: 'POST', url: `/api/flags/${doc}/acknowledge`, headers: { cookie: s.cookie } })).statusCode).toBe(204);
    await s.pipeline.drain();
    expect(s.pending.get(B)!.stage).toBe('SAVED');
  });

  it('acknowledging an unknown document is 404; flags require a session', async () => {
    const s = await buildTestServer();
    expect((await s.app.inject({ method: 'POST', url: '/api/flags/doc-x/acknowledge', headers: { cookie: s.cookie } })).statusCode).toBe(404);
    expect((await s.app.inject({ method: 'GET', url: '/api/flags' })).statusCode).toBe(401);
  });
});

it('V10 on the dev server: FAKE_FAIL=docs:changed-by-other flags the second save', async () => {
  const s = await buildTestServer({ faults: ['docs:changed-by-other'] });
  expect((await saveOne(s, A)).stage).toBe('SAVED');
  expect(await saveOne(s, B)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });
  expect((await s.app.inject({ method: 'GET', url: '/api/flags', headers: { cookie: s.cookie } })).json()).toHaveLength(1);
});
