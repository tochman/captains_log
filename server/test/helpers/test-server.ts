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
import { registerAuthRoutes } from '../../src/http/routes/auth';
import { registerGoogleRoutes } from '../../src/http/routes/google';
import { registerMeRoutes } from '../../src/http/routes/me';
import { logSink } from '../setup/log-leak';
import { registerFlagRoutes } from '../../src/http/routes/flags';
import { registerJournalRoutes } from '../../src/http/routes/journal';
import { registerPrivacyRoutes } from '../../src/http/routes/privacy';
import { createRevisionTrust } from '../../src/journal/revision-trust';
import { createGoogleConnection, REQUIRED_SCOPES } from '../../src/auth/google-connection';
import { ensureJournalRoot } from '../../src/journal/bootstrap';
import { createFakeTranscriber } from '../../src/providers/fake/transcriber';
import { createFakeComposer } from '../../src/providers/fake/composer';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { fakeClock } from './fake-clock';
import { createFakeGoogleOAuth } from '../../src/auth/fake-google-oauth';

export const OWNER_SUB = 'owner-sub-fictional-1';
export const PUBLIC_URL = 'https://log.example.test';

export async function buildTestServer(
  opts: {
    faults?: string[];
    now?: string;
    dataDir?: string;
    connected?: boolean;
    production?: boolean;
    graceDays?: number;
    /** Share a journal between server instances (restart tests). */
    journal?: ReturnType<typeof createFakeJournalStore>;
  } = {},
) {
  const faults = opts.faults ?? [];
  const clock = fakeClock(opts.now ?? '2026-12-11T10:00:00Z');
  const dataDir = opts.dataDir ?? mkdtempSync(join(tmpdir(), 'cl-server-'));
  const db = openDb(join(dataDir, 'state.sqlite'));
  const vault = createVault(Buffer.alloc(32, 5));
  const sessions = createSessionStore(db, clock.now);
  const journal = opts.journal ?? createFakeJournalStore({ faults });
  const google = createFakeGoogleOAuth();
  const connection = createGoogleConnection(db, vault, google.oauth, clock.now);
  const root = { journal, connection, timezone: 'Europe/Stockholm', now: clock.now };
  if ((opts.connected ?? true) && connection.status() !== 'CONNECTED') connection.store({ refreshToken: 'rt-seeded', scopes: [...REQUIRED_SCOPES] });
  const pending = createPendingStore(db, clock.now, { graceDays: opts.graceDays ?? 7 });
  const transcriber = createFakeTranscriber(faults);
  const composer = createFakeComposer(faults);
  const blobs = createBlobStore(db, vault, join(dataDir, 'blobs'));
  const trust = createRevisionTrust(db, clock.now);
  const logger = createLogger(logSink);
  const pipeline = createPipeline({
    log: (o) => logger.info(o),
    trust,
    pending,
    blobs,
    transcriber,
    composer,
    journal,
    rootFolderId: () => ensureJournalRoot(root),
    timezone: 'Europe/Stockholm',
    now: clock.now,
  });
  const app = await buildApp({
    sessions,
    logger,
    production: opts.production ?? false,
    publicUrl: PUBLIC_URL,
    register: (a) => {
      const auth = { publicUrl: PUBLIC_URL, oauth: google.oauth, ownerSub: OWNER_SUB, now: clock.now };
      registerAuthRoutes(a, { ...auth, sessions });
      registerGoogleRoutes(a, { ...auth, connection, ensureRoot: () => ensureJournalRoot(root) });
      registerMeRoutes(a, { db, connection });
      registerItemRoutes(a, pipeline);
      registerPrivacyRoutes(a);
      registerJournalRoutes(a, { journal, rootFolderId: () => ensureJournalRoot(root), now: clock.now });
      registerFlagRoutes(a, { trust, journal, rootFolderId: () => ensureJournalRoot(root), pending, retry: (id) => pipeline.retry(id), journalLock: pipeline.journalLock });
    },
  });
  const ensureRoot = () => ensureJournalRoot(root);
  const rootFolderId = opts.connected ?? true ? await ensureRoot() : null;
  const { token } = sessions.create();
  return { app, db, clock, trust, journal, google, connection, pending, blobs, pipeline, sessions, rootFolderId: rootFolderId!, ensureRoot, transcriber, composer, dataDir, cookie: `cl_session=${token}` };
}
