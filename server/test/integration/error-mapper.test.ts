import { describe, it, expect } from 'vitest';
import { buildTestApp } from '../helpers/test-app';
import { HttpError } from '../../src/errors';

describe('error mapper (contracts/http-api.md § Error shape)', () => {
  it('passes HttpError bodies through', async () => {
    const { app, ownerCookie } = await buildTestApp((a) =>
      a.get('/api/x', async () => {
        throw new HttpError(409, { error: { code: 'CONFLICT', message: 'Already handled.', action: 'NONE' } });
      }),
    );
    const res = await app.inject({ url: '/api/x', headers: { cookie: ownerCookie } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('CONFLICT');
  });

  it('maps malformed requests to VALIDATION and oversize bodies to PAYLOAD_TOO_LARGE', async () => {
    const { app, ownerCookie } = await buildTestApp((a) => {
      a.post('/api/json', async () => ({ ok: true }));
      a.get('/api/big', async () => {
        throw Object.assign(new Error('too big'), { statusCode: 413 });
      });
    });
    const bad = await app.inject({ method: 'POST', url: '/api/json', headers: { cookie: ownerCookie, 'content-type': 'application/json' }, payload: '{nope' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION');
    const big = await app.inject({ url: '/api/big', headers: { cookie: ownerCookie } });
    expect(big.statusCode).toBe(413);
    expect(big.json().error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('guards non-API routes too unless they are on the public list (default deny, FR-001)', async () => {
    const { app, ownerCookie } = await buildTestApp((a) => a.get('/healthz', async () => 'ok'));
    expect((await app.inject({ url: '/healthz' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/healthz', headers: { cookie: ownerCookie } })).statusCode).toBe(200);
  });
});
