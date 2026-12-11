import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildTestServer } from '../helpers/test-server';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { loadManifest } from '../../src/journal/manifest';

const ID = '51515151-5151-4515-8515-515151515151';
const hang = () => new Promise<never>(() => {});

describe('US3 restart durability (quickstart V7)', () => {
  it('an item interrupted mid-transcription resumes after restart', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'cl-restart-'));
    const journal = createFakeJournalStore();
    const a = await buildTestServer({ dataDir, journal });
    a.transcriber.transcribe = hang; // the process "dies" during the provider call
    await a.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: a.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await a.app.close();

    const b = await buildTestServer({ dataDir, journal, now: '2026-12-11T10:01:00Z' });
    expect(b.pending.get(ID)!.stage).toBe('AWAITING_TRANSCRIPTION');
    await b.pipeline.tick();
    await b.pipeline.drain();
    expect(b.pending.get(ID)!.stage).toBe('AWAITING_TRANSCRIPTION'); // lease from the dead attempt still holds
    b.clock.advance(5 * 60_000);
    await b.pipeline.tick();
    await b.pipeline.drain();
    expect(b.pending.get(ID)!.stage).toBe('READY_FOR_REVIEW');
  });

  it('an item interrupted mid-save after the write landed is saved exactly once', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'cl-restart-'));
    const journal = createFakeJournalStore();
    const a = await buildTestServer({ dataDir, journal });
    await a.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: a.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await a.pipeline.drain();
    const realWrite = journal.writeManifest;
    const realInsert = journal.applyInsert;
    journal.applyInsert = async (...x) => {
      const r = await realInsert(...x);
      journal.writeManifest = hang; // the insert landed; the process dies before confirming
      return r;
    };
    await a.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: a.cookie }, payload: { text: 'Hello.' } });
    await new Promise((r) => setTimeout(r, 20));
    await a.app.close();
    journal.writeManifest = realWrite;
    journal.applyInsert = realInsert;

    const b = await buildTestServer({ dataDir, journal, now: '2026-12-11T10:06:00Z' });
    expect(b.pending.get(ID)!.stage).toBe('AWAITING_SAVE');
    await b.pipeline.tick();
    await b.pipeline.drain();
    expect(b.pending.get(ID)!.stage).toBe('SAVED');
    const m = await loadManifest(journal, b.rootFolderId);
    expect(journal.writeCount(m.activeDocumentId!)).toBe(1);
    expect((await journal.readDocument(m.activeDocumentId!)).namedRanges).toEqual([`cl-op-${ID}`]);
  });
});
