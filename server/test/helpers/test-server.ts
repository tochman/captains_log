import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../../src/db';
import { createSessionStore } from '../../src/auth/sessions';
import { createVault } from '../../src/crypto/vault';
import { createLogger } from '../../src/log';
import { buildApp } from '../../src/http/app';
import { createPendingStore } from '../../src/pending/store';
import { createBlobStore } from '../../src/pending/blobs';
import { createPipeline } from '../../src/pending/pipeline';
import { registerItemRoutes } from '../../src/http/routes/items';
import { createFakeTranscriber } from '../../src/providers/fake/transcriber';
import { createFakeComposer } from '../../src/providers/fake/composer';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { bootstrapJournal } from '../../src/journal/bootstrap';
import { fakeClock } from './fake-clock';

export async function buildTestServer(opts: { faults?: string[]; now?: string; dataDir?: string } = {}) {
  const faults = opts.faults ?? [];
  const clock = fakeClock(opts.now ?? '2026-12-11T10:00:00Z');
  const dataDir = opts.dataDir ?? mkdtempSync(join(tmpdir(), 'cl-server-'));
  const db = openDb(join(dataDir, 'state.sqlite'));
  const sessions = createSessionStore(db, clock.now);
  const journal = createFakeJournalStore({ faults });
  const { rootFolderId } = await bootstrapJournal(journal, { timezone: 'Europe/Stockholm', projectId: '77777777-7777-4777-8777-777777777777' });
  const pending = createPendingStore(db, clock.now, { graceDays: 7 });
  const blobs = createBlobStore(db, createVault(Buffer.alloc(32, 5)), join(dataDir, 'blobs'));
  const pipeline = createPipeline({
    pending,
    blobs,
    transcriber: createFakeTranscriber(faults),
    composer: createFakeComposer(faults),
    journal,
    rootFolderId: () => rootFolderId,
    now: clock.now,
  });
  const app = await buildApp({ sessions, logger: createLogger({ write: () => {} }), register: (a) => registerItemRoutes(a, pipeline) });
  const { token } = sessions.create();
  return { app, db, clock, journal, pending, blobs, pipeline, rootFolderId, dataDir, cookie: `cl_session=${token}` };
}
