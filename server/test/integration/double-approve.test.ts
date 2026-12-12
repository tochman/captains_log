import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { blocksFromBody } from '../../src/journal/docs-model';
import { loadManifest } from '../../src/journal/manifest';

const ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

describe('two approvals of the same entry at once (spec Edge Cases "double-taps", contracts/http-api.md)', () => {
  it('answers both the same way, keeps the first text, and writes one entry', async () => {
    const journal = createFakeJournalStore({ slow: true });
    const s = await buildTestServer({ journal });
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();

    const approve = (text: string) => s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text } });
    const [first, second] = await Promise.all([approve('First text.'), approve('Second text.')]);
    expect([first.statusCode, second.statusCode]).toEqual([202, 202]); // not a 500 for the second
    expect(first.json()).toEqual(second.json());
    await s.pipeline.drain();

    expect(s.pending.get(ID)!.stage).toBe('SAVED');
    const manifest = await loadManifest(journal, s.rootFolderId);
    const doc = await journal.readDocument(manifest.activeDocumentId!);
    const texts = blocksFromBody(doc.body).filter((b) => b.kind === 'text').map((b) => (b as { text: string }).text);
    expect(texts).toEqual(['First text.']); // the approved text did not change after approval
  });
});
