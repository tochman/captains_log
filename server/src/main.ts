import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config';
import { openDb } from './db';
import { createVault } from './crypto/vault';
import { createLogger } from './log';
import { createSessionStore } from './auth/sessions';
import { createGoogleConnection } from './auth/google-connection';
import { createFakeGoogleOAuth } from './auth/fake-google-oauth';
import { createGoogleOAuthClient } from './google/oauth-client';
import { createFakeJournalStore } from './google/fake-store';
import { createDocsStore } from './google/docs-store';
import { createFakeTranscriber } from './providers/fake/transcriber';
import { createFakeComposer } from './providers/fake/composer';
import { createOpenAITranscriber } from './providers/openai/transcriber';
import { createAnthropicComposer } from './providers/anthropic/composer';
import { createPendingStore } from './pending/store';
import { createBlobStore } from './pending/blobs';
import { createPipeline } from './pending/pipeline';
import { startScheduler } from './pending/scheduler';
import { ensureJournalRoot } from './journal/bootstrap';
import { buildApp } from './http/app';
import { registerAuthRoutes } from './http/routes/auth';
import { registerGoogleRoutes } from './http/routes/google';
import { registerMeRoutes } from './http/routes/me';
import { registerItemRoutes } from './http/routes/items';
import { registerFlagRoutes } from './http/routes/flags';
import { registerPrivacyRoutes } from './http/routes/privacy';
import { registerAssetLinksRoutes } from './http/routes/assetlinks';
import { createRevisionTrust } from './journal/revision-trust';
import { FAKE_CONSENT_PATH, registerFakeGoogleConsent } from './http/routes/dev-fake-google';

// Composition root (wiring only; excluded from coverage, see docs/testing.md).
const config = loadConfig(process.env);

const now = () => new Date();
mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
const db = openDb(join(config.dataDir, 'state.sqlite'));
const vault = createVault(config.blobKey);
const logger = createLogger();
const fakeGoogle = config.google ? null : createFakeGoogleOAuth(`${config.publicUrl}${FAKE_CONSENT_PATH}`);
const oauth = config.google ? createGoogleOAuthClient({ ...config.google, now }) : fakeGoogle!.oauth;
const connection = createGoogleConnection(db, vault, oauth, now);
const journal =
  config.journalStore === 'google'
    ? createDocsStore({ accessToken: () => connection.accessToken() })
    : createFakeJournalStore({ faults: config.faults }); // development: in memory, lost on restart
const v = config.vendor;
const transcriber = v
  ? createOpenAITranscriber({ apiKey: v.openaiApiKey, baseUrl: v.openaiBaseUrl, model: v.transcribeModel })
  : createFakeTranscriber(config.faults);
const composer = v ? createAnthropicComposer({ apiKey: v.anthropicApiKey, model: v.composeModel }) : createFakeComposer(config.faults);
const ensureRoot = () => ensureJournalRoot({ journal, connection, timezone: config.timezone, now });
const sessions = createSessionStore(db, now);
const pending = createPendingStore(db, now, { graceDays: config.pendingGraceDays });
const trust = createRevisionTrust(db, now);
const pipeline = createPipeline({
  log: (o) => logger.info(o),
  pending,
  trust,
  blobs: createBlobStore(db, vault, join(config.dataDir, 'blobs')),
  transcriber,
  composer,
  journal,
  rootFolderId: ensureRoot,
  timezone: config.timezone,
  now,
});

const app = await buildApp({
  sessions,
  logger,
  production: config.production,
  publicUrl: config.publicUrl,
  register: (a) => {
    const auth = { publicUrl: config.publicUrl, oauth, ownerSub: config.ownerGoogleSub, now };
    registerAuthRoutes(a, { ...auth, sessions });
    registerGoogleRoutes(a, { ...auth, connection, ensureRoot });
    registerMeRoutes(a, { db, connection });
    registerItemRoutes(a, pipeline);
    registerPrivacyRoutes(a, config.providers);
    registerAssetLinksRoutes(a, config.androidCertSha256);
    registerFlagRoutes(a, { trust, journal, rootFolderId: ensureRoot, pending, retry: (id) => pipeline.retry(id) });
    if (fakeGoogle) registerFakeGoogleConsent(a, fakeGoogle, config.ownerGoogleSub);
  },
});
startScheduler(pipeline, (err) => logger.error({ err, event: 'scheduler-tick-failed' }));
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 8787) });
