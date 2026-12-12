import { describe, it, expect } from 'vitest';
import { ErrorBody } from '@captains-log/shared';
import { buildTestServer } from '../helpers/test-server';

type Server = Awaited<ReturnType<typeof buildTestServer>>;
const ID = '71717171-7171-4717-8717-717171717171';
const OTHER = '72727272-7272-4727-8727-727272727272';
// Fictional text only: the suite-wide log check fails the test if these words reach a log.
const put = (s: Server, id: string, body: unknown, cookie: string | null = s.cookie) =>
  s.app.inject({ method: 'PUT', url: `/api/items/${id}/transcript`, headers: cookie ? { cookie, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, payload: JSON.stringify(body) });
const status = (s: Server, id: string) => s.app.inject({ method: 'GET', url: `/api/items/${id}`, headers: { cookie: s.cookie } });

describe('PUT /api/items/{id}/transcript (spec 007, FR-L10)', () => {
  it('starts the entry at "waiting for composition", marked as transcribed on the phone, and the composition goes ahead', async () => {
    const s = await buildTestServer();
    const res = await put(s, ID, { text: 'Fictional dictation about the harbour.', language: 'en' });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ id: ID, stage: 'AWAITING_COMPOSITION', transcribedBy: 'PHONE' });
    expect(s.pending.get(ID)!.transcribedBy).toBe('PHONE');

    await s.pipeline.drain();
    expect(s.pending.get(ID)!.stage).toBe('READY_FOR_REVIEW');
    const review = (await s.app.inject({ method: 'GET', url: `/api/items/${ID}/review`, headers: { cookie: s.cookie } })).json();
    expect(review.transcript).toBe('Fictional dictation about the harbour.'); // the original stays available for comparison (FR-017)
    expect(review.transcribedBy).toBe('PHONE');
    expect((await status(s, ID)).json().transcribedBy).toBe('PHONE');
  });

  it('never involves the transcription provider: no audio was needed or kept', async () => {
    const s = await buildTestServer();
    let called = 0;
    const real = s.transcriber.transcribe.bind(s.transcriber);
    s.transcriber.transcribe = async (i) => (called++, real(i));
    await put(s, ID, { text: 'Fictional words.', language: 'sv' });
    await s.pipeline.drain();
    expect(called).toBe(0);
    expect(s.blobs.kinds(ID)).not.toContain('AUDIO');
  });

  it('is idempotent: the same entry again changes nothing and makes no second composition', async () => {
    const s = await buildTestServer();
    const first = await put(s, ID, { text: 'Fictional first words.', language: 'sv' });
    const again = await put(s, ID, { text: 'Fictional first words.', language: 'sv' });
    expect(again.statusCode).toBe(202);
    expect(again.json().transcribedBy).toBe('PHONE');
    await s.pipeline.drain();
    const later = await put(s, ID, { text: 'Fictional first words.', language: 'sv' }); // after it moved on
    expect(later.statusCode).toBe(202);
    expect(later.json().stage).toBe('READY_FOR_REVIEW');
    expect(first.statusCode).toBe(202);
    expect((await s.app.inject({ method: 'GET', url: '/api/items', headers: { cookie: s.cookie } })).json()).toHaveLength(1);
  });

  it('keeps the first transcript when a different one arrives for the same entry', async () => {
    const s = await buildTestServer();
    await put(s, ID, { text: 'Fictional original.', language: 'en' });
    await put(s, ID, { text: 'Fictional replacement.', language: 'en' });
    await s.pipeline.drain();
    const review = (await s.app.inject({ method: 'GET', url: `/api/items/${ID}/review`, headers: { cookie: s.cookie } })).json();
    expect(review.transcript).toBe('Fictional original.');
  });

  it('refuses a transcript for an entry that already exists from audio, and leaves it alone', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('fictional audio') });
    const res = await put(s, ID, { text: 'Fictional text.', language: 'en' });
    expect(res.statusCode).toBe(409);
    expect(ErrorBody.parse(res.json()).error.code).toBe('CONFLICT');
    await s.pipeline.drain();
    expect(s.pending.get(ID)!.transcribedBy).toBe('CLOUD');
  });

  it('answers a repeat of the audio for an entry that started from a transcript with that entry, without a second one', async () => {
    const s = await buildTestServer();
    await put(s, ID, { text: 'Fictional words.', language: 'sv' });
    const res = await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('fictional audio') });
    expect(res.statusCode).toBe(202);
    expect(res.json().transcribedBy).toBe('PHONE');
    expect(s.blobs.kinds(ID)).not.toContain('AUDIO');
  });

  it('marks an entry that came as audio as transcribed in the cloud', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${OTHER}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('fictional audio') });
    await s.pipeline.drain();
    expect((await status(s, OTHER)).json().transcribedBy).toBe('CLOUD');
    expect((await s.app.inject({ method: 'GET', url: `/api/items/${OTHER}/review`, headers: { cookie: s.cookie } })).json().transcribedBy).toBe('CLOUD');
  });

  it('refuses empty, over-long and badly formed requests, and writes nothing', async () => {
    const s = await buildTestServer();
    for (const body of [{ text: '   ', language: 'sv' }, { text: 'x'.repeat(20_001), language: 'sv' }, { text: 'fine', language: 'fr' }, { text: 'fine' }, {}, { text: 5, language: 'sv' }]) {
      const res = await put(s, ID, body);
      expect(res.statusCode, JSON.stringify(body).slice(0, 40)).toBe(400);
      expect(ErrorBody.parse(res.json()).error.code).toBe('VALIDATION');
    }
    expect((await s.app.inject({ method: 'PUT', url: '/api/items/not-a-uuid/transcript', headers: { cookie: s.cookie, 'content-type': 'application/json' }, payload: '{"text":"fine","language":"sv"}' })).statusCode).toBe(400);
    expect(s.pending.get(ID)).toBeNull();
  });

  it('needs the owner\'s session', async () => {
    const s = await buildTestServer();
    expect((await put(s, ID, { text: 'Fictional words.', language: 'sv' }, null)).statusCode).toBe(401);
    expect(s.pending.get(ID)).toBeNull();
  });

  it('refuses a transcript for an entry that was discarded', async () => {
    const s = await buildTestServer();
    await put(s, ID, { text: 'Fictional words.', language: 'sv' });
    await s.pipeline.drain();
    await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie, 'content-type': 'application/json' }, payload: JSON.stringify({ confirm: true }) });
    expect((await put(s, ID, { text: 'Fictional words.', language: 'sv' })).statusCode).toBe(409);
  });
});
