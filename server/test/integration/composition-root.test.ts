import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config';
import { composeApp } from '../../src/compose';
import { createLogger } from '../../src/log';
import { isPublicRoute } from '../../src/http/app';
import { logSink } from '../setup/log-leak';

const FINGERPRINT = Array.from({ length: 32 }, (_, i) => (i + 1).toString(16).padStart(2, '0'))
  .join(':')
  .toUpperCase();
const base = () => ({
  OWNER_GOOGLE_SUB: 'owner-sub-fictional-1',
  BLOB_KEY: Buffer.alloc(32, 7).toString('base64'),
  DATA_DIR: mkdtempSync(join(tmpdir(), 'cl-compose-')),
});
const development = () => loadConfig(base());
const production = () =>
  loadConfig({
    ...base(),
    NODE_ENV: 'production',
    PUBLIC_URL: 'https://log.example.test',
    GOOGLE_CLIENT_ID: 'client-id-fictional',
    GOOGLE_CLIENT_SECRET: 'client-secret-fictional',
    PROVIDERS: 'vendor',
    OPENAI_API_KEY: 'sk-fictional',
    ANTHROPIC_API_KEY: 'ak-fictional',
    JOURNAL_STORE: 'google',
    ANDROID_CERT_SHA256: FINGERPRINT,
  });

const open: Awaited<ReturnType<typeof composeApp>>['app'][] = [];
async function build(config: ReturnType<typeof loadConfig>) {
  const { app } = await composeApp(config, { logger: createLogger(logSink) });
  open.push(app);
  return app;
}
afterEach(async () => {
  while (open.length) await open.pop()!.close();
});

// Behind Caddy, production sees https through this header.
const via = (config: ReturnType<typeof loadConfig>) => (config.production ? { 'x-forwarded-proto': 'https' } : {});
const concrete = (url: string) => url.replace(/:(\w+)/g, '00000000-0000-4000-8000-000000000000');
const encodedApi = (url: string) => url.replace(/^\/api\//, '/%61pi/');

describe.each([
  ['development', development],
  ['production', production],
])('the composed %s server (FR-001, SC-006)', (_name, make) => {
  it('answers 401 without a session on every route that is not public, however the path is spelled', async () => {
    const config = make();
    const app = await build(config);
    const guarded = app.registeredRoutes.filter((r) => !isPublicRoute(r.url));
    expect(guarded.length).toBeGreaterThanOrEqual(14);
    for (const r of guarded) {
      for (const url of [concrete(r.url), encodedApi(concrete(r.url))]) {
        const res = await app.inject({ method: r.method as 'GET', url, headers: via(config) });
        expect(res.statusCode, `${r.method} ${url}`).toBe(401);
      }
    }
  });
});

describe('the public routes', () => {
  it('are exactly the documented ones in production', async () => {
    const app = await build(production());
    const publicRoutes = app.registeredRoutes.filter((r) => isPublicRoute(r.url)).map((r) => `${r.method} ${r.url}`);
    expect(publicRoutes.sort()).toEqual(
      [
        'GET /',
        'GET /.well-known/assetlinks.json',
        'GET /api/auth/google/callback',
        'GET /api/auth/signin/callback',
        'GET /api/auth/signin/start',
        'GET /fonts/:file',
        'GET /screenshots/:file',
        'POST /api/auth/session',
        'POST /api/auth/signout',
      ].sort(),
    );
  });

  it('leave out the development consent page in production, and serve it in development', async () => {
    const prod = production();
    const prodApp = await build(prod);
    expect(prodApp.registeredRoutes.map((r) => r.url)).not.toContain('/dev/fake-google/consent');
    expect((await prodApp.inject({ url: '/dev/fake-google/consent', headers: via(prod) })).statusCode).toBe(404);

    const devApp = await build(development());
    expect(devApp.registeredRoutes.map((r) => r.url)).toContain('/dev/fake-google/consent');
  });

  it('serve the App Links statement only when a signing fingerprint is configured', async () => {
    const prod = production();
    const withIt = await build(prod);
    const res = await withIt.inject({ url: '/.well-known/assetlinks.json', headers: via(prod) });
    expect(res.statusCode).toBe(200);
    expect(res.json()[0].target.sha256_cert_fingerprints).toEqual([FINGERPRINT]);

    const without = await build(development());
    expect((await without.inject({ url: '/.well-known/assetlinks.json' })).statusCode).toBe(404);
  });
});
