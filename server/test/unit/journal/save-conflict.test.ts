import { describe, it, expect } from 'vitest';
import { classify } from '../../../src/pending/failures';
import { RevisionConflict } from '../../../src/errors';
import { buildTestServer } from '../../helpers/test-server';
import { blocksFromBody } from '../../../src/journal/docs-model';
import { parseStructure } from '../../../src/journal/structure';
import { planInsert } from '../../../src/journal/insertion-planner';
import { loadManifest } from '../../../src/journal/manifest';

const ID = '61616161-6161-4616-8616-616161616161';

describe('revision conflicts (FR-027, research.md §R3)', () => {
  it('after 3 re-plans a conflict stops for the owner instead of retrying blindly', () => {
    expect(classify(new RevisionConflict())).toBe('RETRIES_EXHAUSTED');
  });

  const upload = (s: Awaited<ReturnType<typeof buildTestServer>>) =>
    s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
  const approve = (s: Awaited<ReturnType<typeof buildTestServer>>) =>
    s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });

  it('a persistently changing document ends in SAVE_NEEDS_ACTION with nothing written', async () => {
    const s = await buildTestServer();
    let reads = 0;
    const original = s.journal.applyInsert.bind(s.journal);
    s.journal.applyInsert = async (id) => {
      reads++;
      // The owner keeps editing: the document really has moved on each time.
      const doc = await s.journal.readDocument(id);
      const manifest = await loadManifest(s.journal, s.rootFolderId);
      await original(id, doc.revisionId, planInsert(parseStructure(doc.body), { saveDate: '2026-12-11', text: `Edit ${reads}.`, operationId: `edit-${reads}`, chip: manifest.conventions.markerChip }));
      throw new RevisionConflict();
    };
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });
    await s.pipeline.drain();
    expect(reads).toBe(3);
    expect(s.pending.get(ID)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'RETRIES_EXHAUSTED' });
  });

  it('a refused write against a document that has not changed is a bad request, not a conflict: it stops at once', async () => {
    const s = await buildTestServer();
    let writes = 0;
    s.journal.applyInsert = async () => {
      writes++;
      throw new RevisionConflict(); // what the adapter reports for any 400 on a write
    };
    await upload(s);
    await s.pipeline.drain();
    await approve(s);
    await s.pipeline.drain();
    expect(writes).toBe(1); // not retried three times
    expect(s.pending.get(ID)).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'UNKNOWN' });
  });

  it('re-plans against what the other writer added, and ends up after it (FR-027)', async () => {
    const s = await buildTestServer();
    const original = s.journal.applyInsert.bind(s.journal);
    let first = true;
    s.journal.applyInsert = async (id, revision, plan) => {
      if (first) {
        first = false;
        // Someone else appends an entry for the same day between our read and our write.
        const doc = await s.journal.readDocument(id);
        const manifest = await loadManifest(s.journal, s.rootFolderId);
        await original(id, doc.revisionId, planInsert(parseStructure(doc.body), { saveDate: '2026-12-11', text: 'Someone else.', operationId: 'other', chip: manifest.conventions.markerChip }));
        throw new RevisionConflict();
      }
      return original(id, revision, plan);
    };
    await upload(s);
    await s.pipeline.drain();
    await approve(s);
    await s.pipeline.drain();
    expect(s.pending.get(ID)!.stage).toBe('SAVED');
    const manifest = await loadManifest(s.journal, s.rootFolderId);
    const doc = await s.journal.readDocument(manifest.activeDocumentId!);
    expect(blocksFromBody(doc.body).map((b) => (b.kind === 'text' ? b.text : b.kind))).toEqual(['date', 'blank', 'Someone else.', 'blank', 'Hello.', 'blank']);
  });
});
