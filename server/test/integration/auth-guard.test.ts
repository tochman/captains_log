import { describe, it, expect } from 'vitest';
import { buildTestApp } from '../helpers/test-app';

describe('owner-session guard (FR-001, SC-006)', () => {
  it('rejects every protected route without a session', async () => {
    const { app } = await buildTestApp((a) => {
      a.get('/api/test-protected', async () => ({ ok: true }));
      a.get('/api/auth/test-public', async () => ({ ok: true }));
    });
    const routes = app.registeredRoutes.filter((r) => !r.url.startsWith('/api/auth/'));
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      const res = await app.inject({ method: r.method as 'GET', url: r.url.replace(/:(\w+)/g, '00000000-0000-4000-8000-000000000000') });
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
      expect(res.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: expect.any(String), action: 'SIGN_IN' } });
    }
    expect((await app.inject({ url: '/api/auth/test-public' })).statusCode).toBe(200);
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
