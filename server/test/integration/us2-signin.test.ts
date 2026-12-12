import { describe, it, expect } from 'vitest';
import { buildTestServer, OWNER_SUB, PUBLIC_URL } from '../helpers/test-server';
import { capturedLog } from '../setup/log-leak';

type S = Awaited<ReturnType<typeof buildTestServer>>;

async function startSignin(s: S) {
  const res = await s.app.inject({ url: '/api/auth/signin/start' });
  expect(res.statusCode).toBe(302);
  return res.headers.location as string;
}

/** Runs the browser part of sign-in and returns the App Link the server redirects to. */
async function signinReturn(s: S, sub = OWNER_SUB, name?: string) {
  const query = s.google.consent(await startSignin(s), { sub, name });
  return s.app.inject({ url: `/api/auth/signin/callback?${query}` });
}

const codeFrom = (location: string) => new URL(location).searchParams.get('code')!;

describe('US2 owner sign-in (FR-001…FR-003)', () => {
  it('asks Google only for openid profile (the name shown in the header), with state and S256 PKCE', async () => {
    const s = await buildTestServer();
    const u = new URL(await startSignin(s));
    expect(u.searchParams.get('scope')).toBe('openid profile');
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('state')!.length).toBeGreaterThanOrEqual(32);
    expect(u.searchParams.get('redirect_uri')).toBe(`${PUBLIC_URL}/api/auth/signin/callback`);
  });

  it('owner → App Link with a single-use code → HttpOnly Secure SameSite=Strict session', async () => {
    const s = await buildTestServer();
    const back = await signinReturn(s);
    expect(back.statusCode).toBe(302);
    const location = back.headers.location as string;
    expect(location.startsWith(`${PUBLIC_URL}/app/oauth-return?code=`)).toBe(true);
    const code = codeFrom(location);

    // The code alone grants nothing.
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: `cl_session=${code}` } })).statusCode).toBe(401);

    const ex = await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code } });
    expect(ex.statusCode).toBe(204);
    const cookie = String(ex.headers['set-cookie']);
    expect(cookie).toMatch(/^cl_session=[\w-]{40,};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const session = cookie.split(';')[0]!;
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: session } })).statusCode).toBe(200);

    const again = await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code } });
    expect(again.statusCode).toBe(401);

    const out = await s.app.inject({ method: 'POST', url: '/api/auth/signout', headers: { cookie: session } });
    expect(out.statusCode).toBe(204);
    expect(String(out.headers['set-cookie'])).toMatch(/Max-Age=0.*Secure|Secure.*Max-Age=0/);
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: session } })).statusCode).toBe(401);
  });

  it.each([
    ['the Google display name', 'Fictional Owner', 'Fictional Owner'],
    ['no name when Google sends none', undefined, null],
  ])('GET /api/me returns %s for the session', async (_n, name, expected) => {
    const s = await buildTestServer();
    const code = codeFrom((await signinReturn(s, OWNER_SUB, name)).headers.location as string);
    const ex = await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code } });
    const session = String(ex.headers['set-cookie']).split(';')[0]!;
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: session } })).json().name).toBe(expected);
  });

  it('the App Link code expires after 60 s', async () => {
    const s = await buildTestServer();
    const code = codeFrom((await signinReturn(s)).headers.location as string);
    s.clock.advance(61_000);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code } })).statusCode).toBe(401);
  });

  it('refuses a non-owner account', async () => {
    const s = await buildTestServer();
    const back = await signinReturn(s, 'someone-else');
    expect(back.statusCode).toBe(403);
    expect(back.json().error.code).toBe('FORBIDDEN');
    expect(back.headers['set-cookie']).toBeUndefined();
  });

  it('rejects an unknown or replayed state, and a forged code', async () => {
    const s = await buildTestServer();
    const query = s.google.consent(await startSignin(s), { sub: OWNER_SUB });
    expect((await s.app.inject({ url: `/api/auth/signin/callback?${query}` })).statusCode).toBe(302);
    expect((await s.app.inject({ url: `/api/auth/signin/callback?${query}` })).statusCode).toBe(400);
    expect((await s.app.inject({ url: '/api/auth/signin/callback?code=x&state=forged' })).statusCode).toBe(400);
    expect((await s.app.inject({ url: '/api/auth/signin/callback' })).statusCode).toBe(400);
    const state = new URL(await startSignin(s)).searchParams.get('state')!;
    const forged = await s.app.inject({ url: `/api/auth/signin/callback?code=forged&state=${state}` });
    expect(forged.statusCode).toBe(400);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: {} })).statusCode).toBe(401);
  });

  it('returns to the app when the owner cancels at Google', async () => {
    const s = await buildTestServer();
    const state = new URL(await startSignin(s)).searchParams.get('state')!;
    const res = await s.app.inject({ url: `/api/auth/signin/callback?error=access_denied&state=${state}` });
    expect(res.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?error=cancelled`);
  });

  it('sign-out without a session is harmless', async () => {
    const s = await buildTestServer();
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/signout' })).statusCode).toBe(204);
  });
});

describe('production transport (FR-042)', () => {
  it('redirects plain HTTP to HTTPS and serves HTTPS', async () => {
    const s = await buildTestServer({ production: true });
    const plain = await s.app.inject({ url: '/api/me', headers: { 'x-forwarded-proto': 'http', cookie: s.cookie } });
    expect(plain.statusCode).toBe(308);
    expect(plain.headers.location).toBe(`${PUBLIC_URL}/api/me`);
    expect(plain.headers['set-cookie']).toBeUndefined();
    const secure = await s.app.inject({ url: '/api/me', headers: { 'x-forwarded-proto': 'https', cookie: s.cookie } });
    expect(secure.statusCode).toBe(200);
    expect(secure.headers['strict-transport-security']).toMatch(/max-age=\d+/);
  });

  it('never writes the authorisation code, the state, the exchange code or the session token to the log (FR-003, FR-043)', async () => {
    const s = await buildTestServer();
    const url = await startSignin(s);
    const state = new URL(url).searchParams.get('state')!;
    const query = s.google.consent(url, { sub: OWNER_SUB });
    const googleCode = new URLSearchParams(query).get('code')!;
    const back = await s.app.inject({ url: `/api/auth/signin/callback?${query}` });
    const exchange = codeFrom(back.headers.location as string);
    const session = await s.app.inject({ method: 'POST', url: '/api/auth/session', payload: { code: exchange } });
    const token = /cl_session=([^;]+)/.exec(String(session.headers['set-cookie']))![1]!;
    expect(session.statusCode).toBeLessThan(300);

    const log = capturedLog.join('\n');
    expect(log).toContain('/api/auth/signin/callback'); // the request was logged, as a route and a status only
    for (const secret of [state, googleCode, exchange, token]) expect(log).not.toContain(secret);
    expect(log).not.toMatch(/[?&]code=|[?&]state=/);
  });
});
