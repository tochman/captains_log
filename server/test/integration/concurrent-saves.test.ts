import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { blocksFromBody } from '../../src/journal/docs-model';
import { loadManifest } from '../../src/journal/manifest';

const IDS = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'];

describe('two entries saved at the same time (FR-020, spec Edge Cases "two devices")', () => {
  it('create the year folder and the monthly document once, keep every manifest update, and write every entry once', async () => {
    const journal = createFakeJournalStore({ slow: true });
    const s = await buildTestServer({ journal });
    const headers = { cookie: s.cookie, 'content-type': 'audio/webm' };
    for (const [i, id] of IDS.entries()) {
      await s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers, payload: Buffer.from(`thought ${i + 1}`) });
    }
    await s.pipeline.drain();
    // Approve them all together, so their saves run at the same time.
    await Promise.all(
      IDS.map((id, i) =>
        s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text: `Entry ${i + 1}.` } }),
      ),
    );
    await s.pipeline.drain();

    for (const id of IDS) expect(s.pending.get(id)!.stage, id).toBe('SAVED');
    const rootChildren = await journal.listChildren(s.rootFolderId);
    const yearFolders = rootChildren.filter((c) => c.kind === 'folder');
    expect(yearFolders.map((f) => f.name)).toEqual(['2026']);
    const documents = await journal.listChildren(yearFolders[0]!.id);
    expect(documents.map((d) => d.name)).toEqual(['2026-12 December']);

    const manifest = await loadManifest(journal, s.rootFolderId);
    expect(manifest.years).toHaveLength(1);
    expect(manifest.years[0]!.months).toHaveLength(1);
    expect(manifest.activeDocumentId).toBe(documents[0]!.id);

    const doc = await journal.readDocument(documents[0]!.id);
    const texts = blocksFromBody(doc.body).filter((b) => b.kind === 'text').map((b) => (b as { text: string }).text);
    expect(texts.sort()).toEqual(['Entry 1.', 'Entry 2.', 'Entry 3.']);
    expect(blocksFromBody(doc.body).filter((b) => b.kind === 'date')).toHaveLength(1); // one marker for the day
  });
});
