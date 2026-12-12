import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { loadManifest } from '../../src/journal/manifest';
import { ProviderError } from '../../src/errors';

type S = Awaited<ReturnType<typeof buildTestServer>>;
const ID = '41414141-4141-4414-8414-414141414141';
const MIN = 60_000;

const put = (s: S, text = 'hello harbour') =>
  s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from(text) });
const get = async (s: S) => (await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).json();
const approve = (s: S) => s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello harbour.' } });
const retry = (s: S) => s.app.inject({ method: 'POST', url: `/api/items/${ID}/retry`, headers: { cookie: s.cookie } });
async function entries(s: S) {
  const m = await loadManifest(s.journal, s.rootFolderId);
  if (!m.activeDocumentId) return 0;
  return s.journal.writeCount(m.activeDocumentId);
}
/** Let scheduled automatic retries run, as the 60 s scheduler would. */
async function letTimePass(s: S, minutes: number) {
  for (let i = 0; i < minutes; i++) {
    s.clock.advance(MIN);
    await s.pipeline.tick();
    await s.pipeline.drain();
  }
}

describe('US3 recovery (quickstart V5, V6, V8)', () => {
  it('V5: two transient transcription failures retry automatically, then READY_FOR_REVIEW', async () => {
    const s = await buildTestServer({ faults: ['stt:transient:2'] });
    await put(s);
    await s.pipeline.drain();
    expect(await get(s)).toEqual({ id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: 'TRANSIENT', action: 'RETRY', transcribedBy: 'CLOUD' });
    expect(s.pending.get(ID)!.nextAttemptAt).toBe('2026-12-11T10:01:00.000Z');
    await letTimePass(s, 1);
    expect(s.pending.get(ID)).toMatchObject({ attemptCount: 2, nextAttemptAt: '2026-12-11T10:03:00.000Z' });
    await letTimePass(s, 2);
    expect((await get(s)).stage).toBe('READY_FOR_REVIEW');
    expect(s.blobs.kinds(ID)).not.toContain('AUDIO');
  });

  it('V6: a lost save confirmation is reconciled — exactly one entry', async () => {
    const s = await buildTestServer({ faults: ['docs:lost-confirmation'] });
    await put(s);
    await s.pipeline.drain();
    await approve(s);
    await s.pipeline.drain();
    expect((await get(s)).stage).toBe('AWAITING_SAVE');
    await letTimePass(s, 1);
    expect((await get(s)).stage).toBe('SAVED');
    expect(await entries(s)).toBe(1);
  });

  it('quota and revoked failures are not retried automatically; manual retry resumes from retained material', async () => {
    const s = await buildTestServer({ faults: ['llm:quota'] });
    await put(s);
    await s.pipeline.drain();
    expect(await get(s)).toMatchObject({ stage: 'COMPOSITION_NEEDS_ACTION', lastFailure: 'QUOTA_EXHAUSTED', action: 'RETRY_LATER' });
    await letTimePass(s, 40);
    expect((await get(s)).stage).toBe('COMPOSITION_NEEDS_ACTION');
    s.composer.compose = async ({ transcript }) => ({ text: transcript, uncertainSpans: [] });
    const r = await retry(s);
    expect(r.statusCode).toBe(202);
    await s.pipeline.drain();
    expect((await get(s)).stage).toBe('READY_FOR_REVIEW');
  });

  it('retry is refused outside failed or scheduled stages and for an empty transcript', async () => {
    const s = await buildTestServer();
    await put(s);
    await s.pipeline.drain();
    expect((await retry(s)).statusCode).toBe(409); // READY_FOR_REVIEW
    const e = await buildTestServer();
    await put(e, '  ');
    await e.pipeline.drain();
    expect((await retry(e)).statusCode).toBe(409);
    expect((await e.app.inject({ method: 'POST', url: '/api/items/41414141-4141-4414-8414-000000000000/retry', headers: { cookie: e.cookie } })).statusCode).toBe(404);
  });

  it('"retry now" skips the wait of a scheduled transient retry', async () => {
    const s = await buildTestServer({ faults: ['stt:transient:1'] });
    await put(s);
    await s.pipeline.drain();
    expect((await retry(s)).statusCode).toBe(202);
    await s.pipeline.drain();
    expect((await get(s)).stage).toBe('READY_FOR_REVIEW');
  });

  it('six transient failures in a stage end in RETRIES_EXHAUSTED', async () => {
    const s = await buildTestServer({ faults: ['stt:transient:99'] });
    await put(s);
    await s.pipeline.drain();
    await letTimePass(s, 70);
    expect(await get(s)).toMatchObject({ stage: 'TRANSCRIPTION_NEEDS_ACTION', lastFailure: 'RETRIES_EXHAUSTED', action: 'RETRY' });
    expect(s.blobs.kinds(ID)).toEqual(['AUDIO']);
  });

  it('V8: the list has no content; discard previews the kinds and needs confirmation', async () => {
    const s = await buildTestServer({ faults: ['llm:quota'] });
    await put(s, 'SYNTHETIC-SECRET words');
    await s.pipeline.drain();
    const res = await s.app.inject({ url: '/api/items', headers: { cookie: s.cookie } });
    expect(res.body).not.toContain('SYNTHETIC');
    expect(res.json()).toEqual([
      expect.objectContaining({ id: ID, stage: 'COMPOSITION_NEEDS_ACTION', createdAt: '2026-12-11T10:00:00.000Z', lastFailure: 'QUOTA_EXHAUSTED', action: 'RETRY_LATER' }),
    ]);
    expect(Object.keys(res.json()[0]).sort()).toEqual(['action', 'createdAt', 'deleteAt', 'id', 'lastFailure', 'noticeAt', 'remindAt', 'remindDue', 'stage']);
    const preview = await s.app.inject({ url: `/api/items/${ID}/discard-preview`, headers: { cookie: s.cookie } });
    expect(preview.json()).toEqual({ deletes: ['TRANSCRIPT'] });
    expect((await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie }, payload: { confirm: false } })).statusCode).toBe(400);
    expect(s.blobs.kinds(ID)).toEqual(['TRANSCRIPT']);
    expect((await s.app.inject({ method: 'DELETE', url: `/api/items/${ID}`, headers: { cookie: s.cookie }, payload: { confirm: true } })).statusCode).toBe(204);
    expect(s.blobs.kinds(ID)).toEqual([]);
    expect((await s.app.inject({ url: '/api/items', headers: { cookie: s.cookie } })).json()).toEqual([]);
    expect((await put(s)).statusCode).toBe(409); // tombstoned
  });
});

describe('SC-003 matrix: every failing stage × failure kind ends saved exactly once or recoverable', () => {
  const KINDS = ['TRANSIENT', 'QUOTA_EXHAUSTED', 'AUTH_REVOKED', 'PERMISSION_DENIED', 'UNKNOWN'] as const;
  const STAGES = ['transcription', 'composition', 'save'] as const;

  for (const stage of STAGES) {
    for (const kind of KINDS) {
      it(`${stage} × ${kind}`, async () => {
        const s = await buildTestServer();
        let failOnce = true;
        const boom = () => {
          if (failOnce) {
            failOnce = false;
            throw new ProviderError(kind);
          }
        };
        if (stage === 'transcription') {
          const real = s.transcriber.transcribe;
          s.transcriber.transcribe = async (i) => (boom(), real(i));
        } else if (stage === 'composition') {
          const real = s.composer.compose;
          s.composer.compose = async (i) => (boom(), real(i));
        } else {
          const real = s.journal.applyInsert;
          s.journal.applyInsert = async (...a) => (boom(), real(...a));
        }
        await put(s);
        await s.pipeline.drain();
        const settle = async () => {
          const st = await get(s);
          if (st.stage.endsWith('_NEEDS_ACTION')) {
            expect(st.lastFailure).toBe(kind);
            expect(s.blobs.kinds(ID).length).toBe(1); // recoverable: exactly the material for its next step
            expect((await retry(s)).statusCode).toBe(202);
            await s.pipeline.drain();
          } else if (st.lastFailure === 'TRANSIENT') {
            await letTimePass(s, 1);
          }
        };
        await settle();
        if ((await get(s)).stage === 'READY_FOR_REVIEW') {
          await approve(s);
          await s.pipeline.drain();
          await settle();
        }
        expect((await get(s)).stage).toBe('SAVED');
        expect(await entries(s)).toBe(1);
      });
    }
  }
});
