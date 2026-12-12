import { describe, it, expect } from 'vitest';
import { buildTestServer, OWNER_SUB, PUBLIC_URL } from '../helpers/test-server';
import { REQUIRED_SCOPES } from '../../src/auth/google-connection';
import { ProviderError } from '../../src/errors';

type S = Awaited<ReturnType<typeof buildTestServer>>;
const ID = '12121212-1212-4212-8212-121212121212';

async function connect(s: S, o: { sub?: string; scopes?: string[] } = {}) {
  const start = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie } });
  expect(start.statusCode).toBe(200);
  const url: string = start.json().url;
  const query = s.google.consent(url, { sub: o.sub ?? OWNER_SUB, scopes: o.scopes });
  return { url, res: await s.app.inject({ url: `/api/auth/google/callback?${query}` }) };
}

const tokenRow = (s: S) => s.db.prepare('SELECT * FROM google_connection').get() as Record<string, unknown>;

describe('US2 Google connection (FR-004…FR-007)', () => {
  it('requests exactly drive.file + openid (no email), incrementally', async () => {
    const s = await buildTestServer({ connected: false });
    const { url } = await connect(s);
    expect(new URL(url).searchParams.get('scope')!.split(' ').sort()).toEqual([...REQUIRED_SCOPES].sort());
    expect(new URL(url).searchParams.get('redirect_uri')).toBe(`${PUBLIC_URL}/api/auth/google/callback`);
  });

  it('stores the refresh token encrypted and reports CONNECTED without exposing it', async () => {
    const s = await buildTestServer({ connected: false, now: '2026-12-11T10:00:00Z' });
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: s.cookie } })).json().google.status).toBe('NOT_CONNECTED');
    const { res } = await connect(s);
    expect(res.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?google=connected`);
    const row = tokenRow(s);
    expect(row.status).toBe('CONNECTED');
    expect(row.connected_at).toBe('2026-12-11T10:00:00.000Z');
    expect(JSON.parse(row.granted_scopes as string).sort()).toEqual([...REQUIRED_SCOPES].sort());
    expect(Buffer.isBuffer(row.refresh_token_enc)).toBe(true);
    expect((row.refresh_token_enc as Buffer).includes(Buffer.from('rt-'))).toBe(false);
    const me = await s.app.inject({ url: '/api/me', headers: { cookie: s.cookie } });
    expect(me.json()).toEqual({ owner: true, name: null, google: { status: 'CONNECTED' }, attentionCount: 0 });
    expect(me.body).not.toMatch(/rt-|refresh|token/i);
  });

  it('rejects extra or missing scopes and revokes what was granted', async () => {
    const s = await buildTestServer({ connected: false });
    const extra = await connect(s, { scopes: [...REQUIRED_SCOPES, 'https://www.googleapis.com/auth/drive'] });
    expect(extra.res.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?google=error`);
    expect(s.google.revokeCalls).toHaveLength(1);
    expect(tokenRow(s).status).toBe('NOT_CONNECTED');
    const withEmail = await connect(s, { scopes: [...REQUIRED_SCOPES, 'email'] }); // the account email is not needed (FR-005)
    expect(withEmail.res.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?google=error`);
    expect(tokenRow(s).refresh_token_enc).toBeNull();
    const missing = await connect(s, { scopes: ['openid'] });
    expect(missing.res.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?google=error`);
    expect(tokenRow(s).refresh_token_enc).toBeNull();
  });

  it('refuses connecting a different Google account than the owner', async () => {
    const s = await buildTestServer({ connected: false });
    const { res } = await connect(s, { sub: 'someone-else' });
    expect(res.statusCode).toBe(403);
    expect(tokenRow(s).status).toBe('NOT_CONNECTED');
  });

  it('asks Google for offline access with consent when connecting Drive, but not at sign-in (refresh token)', async () => {
    const s = await buildTestServer({ connected: false });
    const start = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie } });
    expect(new URL(start.json().url).searchParams.get('offline')).toBe('true');
    const signin = await s.app.inject({ url: '/api/auth/signin/start' });
    expect(new URL(signin.headers.location as string).searchParams.get('offline')).toBe('false');
  });

  it('the callback needs a state issued to a signed-in session', async () => {
    const s = await buildTestServer({ connected: false });
    expect((await s.app.inject({ method: 'POST', url: '/api/google/connect/start' })).statusCode).toBe(401);
    expect((await s.app.inject({ url: '/api/auth/google/callback?code=x&state=forged' })).statusCode).toBe(400);
    const start = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie } });
    const state = new URL(start.json().url).searchParams.get('state')!;
    const cancelled = await s.app.inject({ url: `/api/auth/google/callback?error=access_denied&state=${state}` });
    expect(cancelled.headers.location).toBe(`${PUBLIC_URL}/app/oauth-return?google=cancelled`);
  });

  it('disconnect revokes at Google, deletes the token and sets NOT_CONNECTED', async () => {
    const s = await buildTestServer({ connected: false });
    await connect(s);
    const del = await s.app.inject({ method: 'DELETE', url: '/api/google/connection', headers: { cookie: s.cookie } });
    expect(del.statusCode).toBe(204);
    expect(s.google.revokeCalls).toHaveLength(1);
    expect(tokenRow(s)).toMatchObject({ status: 'NOT_CONNECTED', refresh_token_enc: null, granted_scopes: null, connected_at: null });
  });

  it('disconnect still deletes the local token when revocation at Google fails, and says so', async () => {
    const s = await buildTestServer({ connected: false });
    await connect(s);
    s.google.failRevoke();
    const del = await s.app.inject({ method: 'DELETE', url: '/api/google/connection', headers: { cookie: s.cookie } });
    expect(del.statusCode).toBe(200);
    expect(del.json()).toEqual({ revokedAtGoogle: false });
    expect(tokenRow(s).refresh_token_enc).toBeNull();
  });

  it('a revoked token gives AUTH_REVOKED with RECONNECT_GOOGLE, and the save waits', async () => {
    const s = await buildTestServer({ connected: false });
    await connect(s);
    expect(await s.connection.accessToken()).toMatch(/^at-/);
    s.google.revokeExternally();
    await expect(s.connection.accessToken()).rejects.toMatchObject({ kind: 'AUTH_REVOKED' });
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: s.cookie } })).json().google.status).toBe('REVOKED');
  });

  it('saving without a Google connection lands in SAVE_NEEDS_ACTION with RECONNECT_GOOGLE', async () => {
    const s = await buildTestServer({ connected: false });
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('hello') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Hello.' } });
    await s.pipeline.drain();
    const status = (await s.app.inject({ url: `/api/items/${ID}`, headers: { cookie: s.cookie } })).json();
    expect(status).toMatchObject({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'AUTH_REVOKED', action: 'RECONNECT_GOOGLE' });
    expect((await s.app.inject({ url: '/api/me', headers: { cookie: s.cookie } })).json().attentionCount).toBe(1);
  });
});

describe('Google callback failure paths', () => {
  it('a failed code exchange or missing code is a plain 400', async () => {
    const s = await buildTestServer({ connected: false });
    const state = async () => new URL((await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie } })).json().url).searchParams.get('state')!;
    expect((await s.app.inject({ url: `/api/auth/google/callback?state=${await state()}` })).statusCode).toBe(400);
    expect((await s.app.inject({ url: `/api/auth/google/callback?code=bogus&state=${await state()}` })).statusCode).toBe(400);
  });
});

describe('the app finds out when Google access was withdrawn (FR-007, US2 scenario 4)', () => {
  const me = async (s: S) => (await s.app.inject({ url: '/api/me', headers: { cookie: s.cookie } })).json();

  it('shows a grant the owner revoked in Google as REVOKED as soon as the app opens, before anything is recorded', async () => {
    const s = await buildTestServer();
    expect((await me(s)).google.status).toBe('CONNECTED');
    s.clock.advance(6 * 60_000);
    await s.google.oauth.revoke('rt-seeded'); // the owner removes the app in their Google account settings
    expect((await me(s)).google.status).toBe('REVOKED');
    expect(tokenRow(s).status).toBe('REVOKED');
  });

  it('keeps CONNECTED when Google cannot be reached: a network error is not a revocation', async () => {
    const s = await buildTestServer();
    s.google.oauth.refreshAccessToken = async () => {
      throw new ProviderError('TRANSIENT');
    };
    expect((await me(s)).google.status).toBe('CONNECTED');
  });

  it('asks Google at most once every five minutes', async () => {
    const s = await buildTestServer();
    const original = s.google.oauth.refreshAccessToken.bind(s.google.oauth);
    let asked = 0;
    s.google.oauth.refreshAccessToken = async (rt) => {
      asked++;
      return original(rt);
    };
    await me(s);
    await me(s);
    expect(asked).toBe(1);
    s.clock.advance(5 * 60_000 + 1);
    await me(s);
    expect(asked).toBe(2);
  });
});
