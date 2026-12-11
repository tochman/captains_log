import { describe, it, expect } from 'vitest';
import { buildTestApp } from '../helpers/test-app';
import { registerAssetLinksRoutes, ANDROID_PACKAGE } from '../../src/http/routes/assetlinks';

// Android verifies the https://<domain>/app/oauth-return App Link against this file. Without it the
// sign-in return opens in the browser instead of the release app (found while preparing D2, 2026-12-11).
const FP = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':');

describe('GET /.well-known/assetlinks.json', () => {
  it('serves the Digital Asset Links statement for the app, without a session', async () => {
    const { app } = await buildTestApp((a) => registerAssetLinksRoutes(a, [FP]));
    const res = await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.json()).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [FP] },
      },
    ]);
    expect(ANDROID_PACKAGE).toBe('org.captainslog.app');
  });

  it('is absent (404) when no signing certificate is configured', async () => {
    const { app } = await buildTestApp((a) => registerAssetLinksRoutes(a, []));
    expect((await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' })).statusCode).toBe(404);
  });
});
