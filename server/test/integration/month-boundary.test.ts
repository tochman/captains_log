import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { ProviderError } from '../../src/errors';
import { blocksFromBody } from '../../src/journal/docs-model';

const ID = 'b0b0b0b0-b0b0-40b0-80b0-b0b0b0b0b0b0';

describe('approved in one month, saved in the next (spec Edge Cases, FR-022)', () => {
  it('a retried save keeps the date and the document computed at approval', async () => {
    const s = await buildTestServer({ now: '2026-12-31T22:00:00Z' }); // 23:00 on 31 December in Stockholm
    const real = s.journal.applyInsert.bind(s.journal);
    let failed = false;
    s.journal.applyInsert = async (...args) => {
      if (!failed) {
        failed = true;
        throw new ProviderError('TRANSIENT'); // Google is unavailable at midnight
      }
      return real(...args);
    };
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'New Year\'s Eve.' } });
    await s.pipeline.drain();
    expect(s.pending.get(ID)).toMatchObject({ stage: 'AWAITING_SAVE', saveDate: '2026-12-31', lastFailure: 'TRANSIENT' });

    s.clock.advance(3 * 24 * 3_600_000); // now 3 January in Stockholm
    await s.pipeline.tick();
    await s.pipeline.drain();

    const item = s.pending.get(ID)!;
    expect(item).toMatchObject({ stage: 'SAVED', saveDate: '2026-12-31' });
    const folders = (await s.journal.listChildren(s.rootFolderId)).filter((c) => c.kind === 'folder');
    expect(folders.map((f) => f.name)).toEqual(['2026']); // no 2027 folder was made for it
    const doc = await s.journal.readDocument(item.targetDocumentId!);
    const dates = blocksFromBody(doc.body).filter((b) => b.kind === 'date').map((b) => (b as { date: string }).date);
    expect(dates).toEqual(['2026-12-31']);
  });
});
