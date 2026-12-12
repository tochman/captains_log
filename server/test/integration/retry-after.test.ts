import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { ProviderError } from '../../src/errors';

const ID = 'abababab-abab-4bab-8bab-abababababab';

describe('a provider that says how long to wait (FR-035)', () => {
  it('is not asked again before then, even though the normal backoff is shorter', async () => {
    const s = await buildTestServer({ now: '2026-12-11T10:00:00Z' });
    s.transcriber.transcribe = async () => {
      throw new ProviderError('TRANSIENT', 20 * 60_000); // 429 with Retry-After: 1200
    };
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await s.pipeline.drain();
    const item = s.pending.get(ID)!;
    expect(item).toMatchObject({ stage: 'AWAITING_TRANSCRIPTION', lastFailure: 'TRANSIENT', attemptCount: 1 });
    expect(Date.parse(item.nextAttemptAt!)).toBe(Date.parse('2026-12-11T10:20:00Z')); // not 10:01
  });
});
