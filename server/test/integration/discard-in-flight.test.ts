import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { blocksFromBody } from '../../src/journal/docs-model';
import { loadManifest } from '../../src/journal/manifest';

const A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';

/** A promise the test opens by hand, to hold a provider call open while something else happens. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { opened, open };
}
const tick = () => new Promise<void>((r) => setImmediate(r));
type Server = Awaited<ReturnType<typeof buildTestServer>>;
const upload = (s: Server, id: string, text = 'a thought') =>
  s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from(text) });
const discard = (s: Server, id: string) => s.app.inject({ method: 'DELETE', url: `/api/items/${id}`, headers: { cookie: s.cookie }, payload: { confirm: true } });
const approve = (s: Server, id: string, text: string) =>
  s.app.inject({ method: 'POST', url: `/api/items/${id}/approve`, headers: { cookie: s.cookie }, payload: { text } });

// Vitest fails the run on an unhandled rejection, so these also prove the server would not crash.
describe('discarding an entry while a step is still running (FR-038, FR-037, Constitution VII)', () => {
  it('during transcription: nothing is retained afterwards and nothing is thrown', async () => {
    const s = await buildTestServer();
    const g = gate();
    const original = s.transcriber.transcribe.bind(s.transcriber);
    s.transcriber.transcribe = async (req) => {
      await g.opened;
      return original(req);
    };
    await upload(s, A);
    await tick(); // the step is now waiting on the provider
    expect((await discard(s, A)).statusCode).toBe(204);
    g.open();
    await s.pipeline.drain();

    expect(s.pending.get(A)!.stage).toBe('DISCARDED');
    expect(s.blobs.kinds(A)).toEqual([]); // no transcript written after the owner said delete it
  });

  it('during composition: no draft is kept', async () => {
    const s = await buildTestServer();
    const g = gate();
    const original = s.composer.compose.bind(s.composer);
    s.composer.compose = async (req) => {
      await g.opened;
      return original(req);
    };
    await upload(s, A);
    await tick();
    await tick();
    await tick();
    expect(s.pending.get(A)!.stage).toBe('AWAITING_COMPOSITION');
    await discard(s, A);
    g.open();
    await s.pipeline.drain();

    expect(s.pending.get(A)!.stage).toBe('DISCARDED');
    expect(s.blobs.kinds(A)).toEqual([]);
  });

  it('while its approval is still reading the manifest: nothing is approved and nothing is kept', async () => {
    const journal = createFakeJournalStore({ slow: true });
    const s = await buildTestServer({ journal });
    await upload(s, A);
    await s.pipeline.drain();
    const approving = approve(s, A, 'Approved text.');
    await tick(); // the approval is waiting on the manifest
    expect((await discard(s, A)).statusCode).toBe(204);
    expect((await approving).statusCode).toBe(409);
    await s.pipeline.drain();
    expect(s.pending.get(A)!.stage).toBe('DISCARDED');
    expect(s.blobs.kinds(A)).toEqual([]); // no approved text left behind
  });

  it('while it waits its turn to be saved: it is never written to the journal', async () => {
    const journal = createFakeJournalStore();
    const s = await buildTestServer({ journal });
    for (const id of [A, B]) {
      await upload(s, id, `thought ${id}`);
      await s.pipeline.drain();
    }
    const g = gate();
    const original = journal.applyInsert.bind(journal);
    journal.applyInsert = async (...args) => {
      await g.opened; // the first save is held open; the second waits behind it
      return original(...args);
    };
    await approve(s, A, 'First entry.');
    await approve(s, B, 'Second entry.');
    await tick();
    await tick();
    await discard(s, B);
    g.open();
    await s.pipeline.drain();

    expect(s.pending.get(A)!.stage).toBe('SAVED');
    expect(s.pending.get(B)!.stage).toBe('DISCARDED');
    expect(s.blobs.kinds(B)).toEqual([]);
    const manifest = await loadManifest(journal, s.rootFolderId);
    const doc = await journal.readDocument(manifest.activeDocumentId!);
    const texts = blocksFromBody(doc.body).filter((b) => b.kind === 'text').map((b) => (b as { text: string }).text);
    expect(texts).toEqual(['First entry.']);
  });
});
