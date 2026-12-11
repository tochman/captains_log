import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { capturedLog } from '../setup/log-leak';

const ID = '81818181-8181-4818-8818-818181818181';

describe('stage timing logs (T102, SC-001)', () => {
  it('logs each stage with its duration and outcome only', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello there') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello there.' } });
    await s.pipeline.drain();
    const stages = capturedLog.map((l) => JSON.parse(l)).filter((l) => l.event === 'stage');
    expect(stages.map((l) => [l.stage, l.code])).toEqual([
      ['AWAITING_TRANSCRIPTION', 'OK'],
      ['AWAITING_COMPOSITION', 'OK'],
      ['AWAITING_SAVE', 'OK'],
    ]);
    for (const l of stages) {
      expect(Object.keys(l).sort()).toEqual(['code', 'durationMs', 'event', 'level', 'msg', 'operationId', 'stage', 'time', 'pid', 'hostname'].filter((k) => k in l).sort());
      expect(l.durationMs).toBeGreaterThanOrEqual(0);
      expect(l.operationId).toBe(ID);
    }
  });

  it('a failed stage logs the failure kind', async () => {
    const s = await buildTestServer({ faults: ['stt:transient'] });
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await s.pipeline.drain();
    const l = capturedLog.map((x) => JSON.parse(x)).find((x) => x.event === 'stage');
    expect(l).toMatchObject({ stage: 'AWAITING_TRANSCRIPTION', code: 'TRANSIENT' });
  });
});
