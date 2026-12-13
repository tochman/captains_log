import { describe, it, expect } from 'vitest';
import { buildTestApp } from '../helpers/test-app';
import { isPublicRoute } from '../../src/http/app';

describe('owner-session guard (FR-001, SC-006)', () => {
  it('rejects every protected route without a session', async () => {
    const { app } = await buildTestApp((a) => {
      a.get('/api/test-protected', async () => ({ ok: true }));
      a.get('/api/auth/test-public', async () => ({ ok: true }));
    });
    const routes = app.registeredRoutes.filter((r) => !isPublicRoute(r.url));
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      const res = await app.inject({ method: r.method as 'GET', url: r.url.replace(/:(\w+)/g, '00000000-0000-4000-8000-000000000000') });
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
      expect(res.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: expect.any(String), action: 'SIGN_IN' } });
    }
    expect((await app.inject({ url: '/api/auth/test-public' })).statusCode).toBe(200);
  });

  it('refuses a protected route whatever way its path is spelled (FR-001, SC-006)', async () => {
    const { app, ownerCookie } = await buildTestApp((a) => a.get('/api/test-protected', async () => ({ secret: 'journal text' })));
    const spellings = [
      '/api/test-protected',
      '/%61pi/test-protected', // percent-encoded prefix: Fastify decodes it before matching
      '/%61%70%69/test-protected',
      '/api/%74est-protected',
      '/api/test-protected?x=1',
      '/api/test-protected#frag',
      '//api/test-protected',
      '/api//test-protected',
      '/api/./test-protected',
      '/api/../api/test-protected',
      '/API/test-protected',
      '/api/test-protected/',
      '/api/test-protected;x=1',
      '/api/test-protected%2f',
    ];
    for (const url of spellings) {
      const res = await app.inject({ method: 'GET', url });
      expect([401, 404], url).toContain(res.statusCode);
      expect(res.body, url).not.toContain('journal text');
    }
    // The owner still gets in by the encoded spelling: the route is the same route.
    const encoded = await app.inject({ url: '/%61pi/test-protected', headers: { cookie: ownerCookie } });
    expect(encoded.statusCode).toBe(200);
  });

  it('denies by default: a route outside /api is protected unless it is on the public list', async () => {
    const { app, ownerCookie } = await buildTestApp((a) => {
      a.get('/internal/report', async () => ({ ok: true }));
      a.get('/.well-known/assetlinks.json', async () => ({ ok: true }));
      a.get('/dev/fake-google/consent', async () => ({ ok: true }));
      a.get('/api/auth/test-public', async () => ({ ok: true }));
    });
    expect((await app.inject({ url: '/internal/report' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/internal/report', headers: { cookie: ownerCookie } })).statusCode).toBe(200);
    for (const url of ['/.well-known/assetlinks.json', '/dev/fake-google/consent', '/api/auth/test-public']) {
      expect((await app.inject({ url })).statusCode, url).toBe(200);
    }
  });

  it('answers a path that matches no route with a plain 404, not a session prompt', async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ url: '/api/nothing-here' });
    expect(res.statusCode).toBe(404);
  });

  it('admits the owner session and rejects a forged cookie', async () => {
    const { app, ownerCookie } = await buildTestApp((a) => a.get('/api/test-protected', async () => ({ ok: true })));
    expect((await app.inject({ url: '/api/test-protected', headers: { cookie: ownerCookie } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/test-protected', headers: { cookie: 'cl_session=forged' } })).statusCode).toBe(401);
  });

  it('maps unexpected errors to a plain message without echoing details', async () => {
    const { app, ownerCookie } = await buildTestApp((a) =>
      a.get('/api/test-boom', async () => {
        throw new Error('SYNTHETIC-JOURNAL-MARKER leaked');
      }),
    );
    const res = await app.inject({ url: '/api/test-boom', headers: { cookie: ownerCookie } });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('SYNTHETIC-JOURNAL-MARKER');
  });
});
