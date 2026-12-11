import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../../helpers/test-server';

const ID = '31313131-3131-4313-8313-313131313131';
const DAY = 86_400_000;

async function withItem(graceDays?: number) {
  const s = await buildTestServer({ faults: ['llm:quota'], graceDays });
  await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
  await s.pipeline.drain();
  return s;
}
const list = async (s: Awaited<ReturnType<typeof buildTestServer>>) =>
  (await s.app.inject({ url: '/api/items', headers: { cookie: s.cookie } })).json();

describe('retention (FR-034, SC-009)', () => {
  it('reminds on day 23, gives notice on day 30 and records when each was shown', async () => {
    const s = await withItem();
    expect((await list(s))[0]).toMatchObject({ remindDue: null, deleteAt: '2027-01-17T10:00:00.000Z', remindAt: '2027-01-03T10:00:00.000Z', noticeAt: '2027-01-10T10:00:00.000Z' });
    s.clock.advance(23 * DAY);
    expect((await list(s))[0].remindDue).toBe('REMINDER');
    expect(s.pending.get(ID)!.reminderShownAt).toBe(s.clock.now().toISOString());
    s.clock.advance(7 * DAY);
    expect((await list(s))[0].remindDue).toBe('DELETE_NOTICE');
    expect(s.pending.get(ID)!.noticeShownAt).toBe(s.clock.now().toISOString());
  });

  it('at deleteAt the item expires and its blobs are deleted; the tombstone blocks re-upload, then is purged', async () => {
    const s = await withItem(2);
    expect(s.pending.get(ID)!.deleteAt).toBe('2027-01-12T10:00:00.000Z');
    s.clock.advance(32 * DAY - 1);
    await s.pipeline.tick();
    expect(s.pending.get(ID)!.stage).toBe('COMPOSITION_NEEDS_ACTION');
    s.clock.advance(1);
    await s.pipeline.tick();
    expect(s.pending.get(ID)!.stage).toBe('EXPIRED');
    expect(s.blobs.kinds(ID)).toEqual([]);
    s.cookie = `cl_session=${s.sessions.create().token}`; // 32 idle days ended the old session
    expect(await list(s)).toEqual([]);
    const again = await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    expect(again.statusCode).toBe(409);
    s.clock.advance(30 * DAY);
    await s.pipeline.tick();
    expect(s.pending.get(ID)).toBeNull();
  });
});
