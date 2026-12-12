import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { blocksFromBody } from '../../src/journal/docs-model';
import { loadManifest } from '../../src/journal/manifest';

const ID = '88888888-8888-4888-8888-888888888888';
const spoken = (s: string) => Buffer.from(s, 'utf8');

async function upload(s: Awaited<ReturnType<typeof buildTestServer>>, id: string, text: string) {
  return s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: spoken(text) });
}

describe('US1: record → review → save (quickstart V1, V2)', () => {
  it('runs the full flow and reports SAVED only after the store confirms', async () => {
    const s = await buildTestServer();
    const put = await upload(s, ID, 'i i walked to the ??Kastellholmen?? bridge');
    expect(put.statusCode).toBe(202);
    expect(put.json()).toMatchObject({ id: ID, stage: 'AWAITING_TRANSCRIPTION' });
    await s.pipeline.drain();
    expect(s.blobs.kinds(ID).sort()).toEqual(['COMPOSED', 'TRANSCRIPT']); // audio deleted after transcription

    const status = await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } });
    expect(status.json()).toEqual({ id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE', transcribedBy: 'CLOUD' });

    const review = (await s.app.inject({ url: `/api/items/${ID}/review`, headers: { cookie: s.cookie } })).json();
    expect(review.transcript).toBe('i i walked to the ??Kastellholmen?? bridge');
    expect(review.composed).toBe('I walked to the Kastellholmen bridge');
    expect(review.uncertainSpans).toEqual([{ start: 16, end: 29 }]);

    const approve = await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'I walked to the Kastellholmen bridge.' } });
    expect(approve.statusCode).toBe(202);
    expect(approve.json().stage).toBe('AWAITING_SAVE');
    await s.pipeline.drain();

    const done = (await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).json();
    expect(done.stage).toBe('SAVED');
    expect(s.blobs.kinds(ID)).toEqual([]);

    const m = await loadManifest(s.journal, s.rootFolderId);
    const doc = await s.journal.readDocument(m.activeDocumentId!);
    expect(blocksFromBody(doc.body)).toEqual([
      { kind: 'date', date: '2026-12-11', chip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' } },
      { kind: 'blank' },
      { kind: 'text', text: 'I walked to the Kastellholmen bridge.' },
      { kind: 'blank' },
    ]);
    expect(m.years[0]!.months[0]!.lastTrustedRevisionId).toBe(doc.revisionId);
    expect(s.pending.get(ID)).toMatchObject({ saveDate: '2026-12-11', targetDocumentId: m.activeDocumentId, savedRevisionId: doc.revisionId });
  });

  it('a second entry the same day is appended to the end of the same marker', async () => {
    const s = await buildTestServer();
    for (const [id, text] of [
      ['99999999-9999-4999-8999-999999999991', 'older thought'],
      ['99999999-9999-4999-8999-999999999992', 'newer thought'],
    ] as const) {
      await upload(s, id, text);
      await s.pipeline.drain();
      await s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text } });
      await s.pipeline.drain();
    }
    const m = await loadManifest(s.journal, s.rootFolderId);
    const texts = blocksFromBody((await s.journal.readDocument(m.activeDocumentId!)).body).map((b) => (b.kind === 'text' ? b.text : b.kind));
    expect(texts).toEqual(['date', 'blank', 'older thought', 'blank', 'newer thought', 'blank']);
  });

  it('is idempotent: repeated upload and approve create nothing new', async () => {
    const s = await buildTestServer();
    await upload(s, ID, 'hello');
    await s.pipeline.drain();
    expect((await upload(s, ID, 'something else')).json()).toMatchObject({ id: ID, stage: 'READY_FOR_REVIEW' });
    await s.pipeline.drain();
    expect((await s.app.inject({ url: `/api/items/${ID}/review`, headers: { cookie: s.cookie } })).json().transcript).toBe('hello');
    const approve = () => s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });
    expect((await approve()).statusCode).toBe(202);
    expect((await approve()).statusCode).toBe(202);
    await s.pipeline.drain();
    const m = await loadManifest(s.journal, s.rootFolderId);
    expect(s.journal.writeCount(m.activeDocumentId!)).toBe(1);
    expect((await approve()).json().stage).toBe('SAVED');
  });

  it('an empty transcript stops with EMPTY_TRANSCRIPT and offers no review (spec Edge Cases)', async () => {
    const s = await buildTestServer();
    await upload(s, ID, '   ');
    await s.pipeline.drain();
    expect((await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).json()).toEqual({ id: ID, stage: 'TRANSCRIPTION_NEEDS_ACTION', lastFailure: 'EMPTY_TRANSCRIPT', action: 'DISCARD', transcribedBy: 'CLOUD' });
    expect((await s.app.inject({ url: `/api/items/${ID}/review`, headers: { cookie: s.cookie } })).statusCode).toBe(409);
  });

  it('validates input: bad ids, empty approval, approval before review, unknown items', async () => {
    const s = await buildTestServer({ faults: ['stt:quota'] });
    expect((await upload(s, 'not-a-uuid', 'x')).statusCode).toBe(400);
    expect((await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.alloc(0) })).statusCode).toBe(400);
    expect((await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).statusCode).toBe(404);
    await upload(s, ID, 'hello');
    await s.pipeline.drain();
    expect((await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).json()).toMatchObject({ stage: 'TRANSCRIPTION_NEEDS_ACTION', lastFailure: 'QUOTA_EXHAUSTED', action: 'RETRY_LATER' });
    const early = await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'x' } });
    expect(early.statusCode).toBe(409);
    const empty = await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: '   ' } });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.code).toBe('VALIDATION');
  });

  it('discarding at review deletes retained material', async () => {
    const s = await buildTestServer();
    await upload(s, ID, 'hello');
    await s.pipeline.drain();
    const del = await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie }, payload: { confirm: true } });
    expect(del.statusCode).toBe(204);
    expect(s.blobs.kinds(ID)).toEqual([]);
    expect(s.pending.get(ID)!.stage).toBe('DISCARDED');
    const noConfirm = await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie }, payload: {} });
    expect(noConfirm.statusCode).toBe(400);
  });
});

describe('US1 failure landing stages (retries arrive in US3)', () => {
  const approveFlow = async (s: Awaited<ReturnType<typeof buildTestServer>>) => {
    await upload(s, ID, 'hello');
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });
    await s.pipeline.drain();
    return s.pending.get(ID)!;
  };

  it('a composition failure keeps the transcript and lands in COMPOSITION_NEEDS_ACTION', async () => {
    const s = await buildTestServer({ faults: ['llm:quota'] });
    await upload(s, ID, 'hello');
    await s.pipeline.drain();
    expect(s.pending.get(ID)).toMatchObject({ stage: 'COMPOSITION_NEEDS_ACTION', lastFailure: 'QUOTA_EXHAUSTED' });
    expect(s.blobs.kinds(ID)).toEqual(['TRANSCRIPT']);
  });

  it('a transient save failure keeps the approved text and schedules a retry (US3)', async () => {
    const s = await buildTestServer({ faults: ['docs:lost-confirmation'] });
    expect(await approveFlow(s)).toMatchObject({ stage: 'AWAITING_SAVE', lastFailure: 'TRANSIENT', nextAttemptAt: '2026-12-11T10:01:00.000Z' });
    expect(s.blobs.kinds(ID)).toEqual(['APPROVED']);
  });

  it('an unexpected error is classified UNKNOWN, never leaked', async () => {
    const s = await buildTestServer();
    s.journal.readDocument = async () => {
      throw new Error('SYNTHETIC-JOURNAL-MARKER');
    };
    expect(await approveFlow(s)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'UNKNOWN' });
  });

  it('DELETE without a body is rejected', async () => {
    const s = await buildTestServer();
    await upload(s, ID, 'hello');
    expect((await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).statusCode).toBe(400);
  });
});
