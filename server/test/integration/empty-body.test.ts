import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';

// Found on a tablet against the live server (2026-12-12): Capacitor's native HTTP layer can send a
// body-less POST/DELETE with a Content-Type header and an empty body. Fastify then refused it
// (400 for empty JSON, 415 for other types) before the route ran, so "Connect Google" and
// "Retry" only showed "The request was not valid."
const EMPTY_BODY_TYPES = ['application/json', 'application/json; charset=utf-8', 'application/x-www-form-urlencoded', 'application/octet-stream', 'text/plain'];

describe('body-less requests with a Content-Type and an empty body', () => {
  it.each(EMPTY_BODY_TYPES)('start Google connection with %s', async (type) => {
    const s = await buildTestServer({ connected: false });
    const r = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie, 'content-type': type, 'content-length': '0' } });
    expect(r.statusCode).toBe(200);
    expect(r.json().url).toMatch(/^https?:\/\//);
  });

  it('treats a request with neither Content-Length nor Transfer-Encoding as having no body (HTTP/1.1)', async () => {
    const s = await buildTestServer({ connected: false });
    const r = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie, 'content-type': 'application/json' } });
    expect(r.statusCode).toBe(200);
  });

  it('disconnect Google and sign out with an empty JSON body', async () => {
    const s = await buildTestServer();
    const headers = { cookie: s.cookie, 'content-type': 'application/json', 'content-length': '0' };
    expect((await s.app.inject({ method: 'DELETE', url: '/api/google/connection', headers })).statusCode).toBeLessThan(300);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/signout', headers })).statusCode).toBeLessThan(300);
  });

  it('still refuses an empty recording upload', async () => {
    const s = await buildTestServer();
    const r = await s.app.inject({
      method: 'PUT',
      url: '/api/items/11111111-1111-4111-8111-111111111111/audio',
      headers: { cookie: s.cookie, 'content-type': 'audio/webm', 'content-length': '0' },
    });
    expect(r.statusCode).toBe(400);
  });

  it('still refuses malformed JSON where a body is required', async () => {
    const s = await buildTestServer();
    const r = await s.app.inject({
      method: 'POST',
      url: '/api/items/11111111-1111-4111-8111-111111111111/approve',
      headers: { cookie: s.cookie, 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(r.statusCode).toBe(400);
  });
});
