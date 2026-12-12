import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { monthlyDocumentTitle } from '../../src/journal/target';
import { loadManifest } from '../../src/journal/manifest';

const A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
type Server = Awaited<ReturnType<typeof buildTestServer>>;

async function save(s: Server, id: string, text: string) {
  await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
  await s.pipeline.drain();
  await s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text } });
  await s.pipeline.drain();
  return s.pending.get(id)!;
}
const edit = (s: Server) => s.journal as unknown as { simulateExternalEdit(id: string): void };

describe('documents the app has not verified (FR-040, FR-041, assessment finding)', () => {
  it('a month document found in Drive by name is not trusted until its last change is known to be the owner\'s', async () => {
    const s = await buildTestServer();
    const folder = (await s.journal.ensureFolder(s.rootFolderId, '2026')).id;
    s.journal.seedChild(folder, { id: 'doc-by-hand', name: monthlyDocumentTitle('2026-12-01'), kind: 'document' });
    edit(s).simulateExternalEdit('doc-by-hand'); // last changed by someone else

    expect(await save(s, A, 'First.')).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });
    expect(s.journal.writeCount('doc-by-hand')).toBe(0);
    const manifest = await loadManifest(s.journal, s.rootFolderId);
    expect(manifest.years[0]!.months[0]!.lastTrustedRevisionId).toBeNull(); // not recorded as trusted
  });

  it('the same document is used when its last change was the owner\'s, and is trusted from then on', async () => {
    const s = await buildTestServer();
    const folder = (await s.journal.ensureFolder(s.rootFolderId, '2026')).id;
    s.journal.seedChild(folder, { id: 'doc-by-hand', name: monthlyDocumentTitle('2026-12-01'), kind: 'document' });
    expect(await save(s, A, 'First.')).toMatchObject({ stage: 'SAVED', targetDocumentId: 'doc-by-hand' });
    expect((await loadManifest(s.journal, s.rootFolderId)).years[0]!.months[0]!.lastTrustedRevisionId).toBe(s.journal.peekRevision('doc-by-hand'));
  });

  it('after the manifest is rebuilt, an edit made by someone else in the meantime is noticed, not silently trusted', async () => {
    const s = await buildTestServer();
    const first = await save(s, A, 'First.');
    expect(first.stage).toBe('SAVED');
    (s.journal as unknown as { deleteManifest(root: string): void }).deleteManifest(s.rootFolderId); // damaged: rebuilt on the next save
    edit(s).simulateExternalEdit(first.targetDocumentId!);

    expect(await save(s, B, 'Second.')).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'DOCUMENT_FLAGGED' });
  });
});
