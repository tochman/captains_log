import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';

const A = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const B = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';

async function saved(s: Awaited<ReturnType<typeof buildTestServer>>, id: string, text: string) {
  await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
  await s.pipeline.drain();
  await s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text } });
  await s.pipeline.drain();
  return s.pending.get(id)!;
}

describe('the month\'s document is gone from Drive (FR-031, assessment finding)', () => {
  it('asks the owner to look at the document, not to reconnect Google', async () => {
    const s = await buildTestServer();
    const first = await saved(s, A, 'First.');
    expect(first.stage).toBe('SAVED');
    s.journal.deleteDocument(first.targetDocumentId!); // trashed in Drive; the manifest still lists it

    const second = await saved(s, B, 'Second.');
    expect(second).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS' });
    const status = (await s.app.inject({ url: `/api/items/${B}`, headers: { cookie: s.cookie } })).json();
    expect(status.action).toBe('REVIEW_DOCUMENT');
  });

  it('a document that is still there but unreadable stays a permissions problem', async () => {
    const s = await buildTestServer();
    const first = await saved(s, A, 'First.');
    s.journal.denyAccess(first.targetDocumentId!);
    const second = await saved(s, B, 'Second.');
    expect(second).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'PERMISSION_DENIED' });
  });
});
