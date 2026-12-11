import { describe, it, expect } from 'vitest';
import { classify } from '../../../src/pending/failures';
import { RevisionConflict } from '../../../src/errors';
import { buildTestServer } from '../../helpers/test-server';

const ID = '61616161-6161-4616-8616-616161616161';

describe('revision conflicts (FR-027, research.md §R3)', () => {
  it('after 3 re-plans a conflict stops for the owner instead of retrying blindly', () => {
    expect(classify(new RevisionConflict())).toBe('RETRIES_EXHAUSTED');
  });

  it('a persistently changing document ends in SAVE_NEEDS_ACTION with nothing written', async () => {
    const s = await buildTestServer();
    let reads = 0;
    s.journal.applyInsert = async () => {
      reads++;
      throw new RevisionConflict();
    };
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });
    await s.pipeline.drain();
    expect(reads).toBe(3);
    expect(s.pending.get(ID)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'RETRIES_EXHAUSTED' });
  });
});
