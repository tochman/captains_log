import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config';
import { openDb } from './db';
import { createVault } from './crypto/vault';
import { createLogger, type Logger } from './log';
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
import { ensureJournalRoot } from './journal/bootstrap';
import { buildApp } from './http/app';
import { registerAuthRoutes } from './http/routes/auth';
import { registerGoogleRoutes } from './http/routes/google';
import { registerMeRoutes } from './http/routes/me';
import { registerItemRoutes } from './http/routes/items';
import { registerFlagRoutes } from './http/routes/flags';
import { registerJournalRoutes } from './http/routes/journal';
import { registerPrivacyRoutes } from './http/routes/privacy';
import { registerAssetLinksRoutes } from './http/routes/assetlinks';
import { registerLandingRoutes } from './http/landing';
import { createRevisionTrust } from './journal/revision-trust';
import { FAKE_CONSENT_PATH, registerFakeGoogleConsent } from './http/routes/dev-fake-google';

/**
 * The composition root: config → adapters → app. It is a function, not top-level code, so the real
 * route table can be tested (server/test/integration/composition-root.test.ts). Nothing listens here.
 */
export async function composeApp(config: Config, opts: { logger?: Logger } = {}) {
  const now = () => new Date();
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const db = openDb(join(config.dataDir, 'state.sqlite'));
  const vault = createVault(config.blobKey);
  const logger = opts.logger ?? createLogger();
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
      registerJournalRoutes(a, { journal, rootFolderId: ensureRoot, now });
      registerPrivacyRoutes(a, config.providers);
      registerAssetLinksRoutes(a, config.androidCertSha256);
      registerLandingRoutes(a, { publicUrl: config.publicUrl });
      registerFlagRoutes(a, { trust, journal, rootFolderId: ensureRoot, pending, retry: (id) => pipeline.retry(id), journalLock: pipeline.journalLock });
      if (fakeGoogle) registerFakeGoogleConsent(a, fakeGoogle, config.ownerGoogleSub);
    },
  });
  return { app, pipeline, logger };
}
