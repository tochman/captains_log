import { describe, it, expect, vi } from 'vitest';
import { createGoogleOAuthClient } from '../../src/google/oauth-client';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: 'RS256' })}.${b64(claims)}.sig`;
const NOW = new Date('2026-12-11T10:00:00Z');
const good = { iss: 'https://accounts.google.com', aud: 'client-1', sub: 'sub-1', exp: NOW.getTime() / 1000 + 300 };

function client(responses: Array<[number, unknown]>) {
  const fetchImpl = vi.fn(async () => {
    const [status, body] = responses.shift()!;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  });
  return { fetchImpl, c: createGoogleOAuthClient({ clientId: 'client-1', clientSecret: 'secret-1', fetchImpl, now: () => NOW }) };
}

describe('Google OAuth client (contract against mocked HTTP)', () => {
  it('builds an authorization URL with PKCE; offline access always asks for consent, so Google returns a refresh token', () => {
    const { c } = client([]);
    const u = new URL(c.authorizeUrl({ state: 's', codeChallenge: 'ch', redirectUri: 'https://h/cb', scopes: ['openid', 'email'], offline: true }));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: 'client-1',
      response_type: 'code',
      scope: 'openid email',
      state: 's',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
      redirect_uri: 'https://h/cb',
    });
    // Found against real Google (2026-12-12): with include_granted_scopes the sign-in's `profile`
    // came back too, and the exact-scope check refused the Drive connection.
    expect(u.searchParams.has('include_granted_scopes')).toBe(false);
  });

  it('asks for neither offline access nor consent when only identity is needed (sign-in)', () => {
    const { c } = client([]);
    const u = new URL(c.authorizeUrl({ state: 's', codeChallenge: 'ch', redirectUri: 'https://h/cb', scopes: ['openid', 'email', 'profile'], offline: false }));
    for (const k of ['access_type', 'prompt', 'include_granted_scopes']) expect(u.searchParams.has(k)).toBe(false);
  });

  it('exchanges a code, checks the ID token claims and normalises scopes', async () => {
    const { c, fetchImpl } = client([[200, { id_token: idToken(good), refresh_token: 'rt', scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file' }]]);
    const r = await c.exchangeCode({ code: 'c', codeVerifier: 'v', redirectUri: 'https://h/cb' });
    expect(r).toEqual({ sub: 'sub-1', name: null, refreshToken: 'rt', scopes: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toMatchObject({ grant_type: 'authorization_code', code_verifier: 'v', client_secret: 'secret-1' });
  });

  it('normalises the long name Google uses for the profile scope', async () => {
    const { c } = client([[200, { id_token: idToken(good), scope: 'openid https://www.googleapis.com/auth/userinfo.profile' }]]);
    const r = await c.exchangeCode({ code: 'c', codeVerifier: 'v', redirectUri: 'https://h/cb' });
    expect(r.scopes).toEqual(['openid', 'profile']);
  });

  it.each([
    ['a name claim (profile scope)', { name: '  Fictional Owner ' }, 'Fictional Owner'],
    ['no name claim', {}, null],
    ['a non-string name', { name: 42 }, null],
    ['an empty name', { name: '   ' }, null],
    ['an overlong name, cut to 100 characters', { name: 'x'.repeat(300) }, 'x'.repeat(100)],
  ])('reads the display name from %s', async (_n, extra, expected) => {
    const { c } = client([[200, { id_token: idToken({ ...good, ...extra }), scope: 'openid profile' }]]);
    expect((await c.exchangeCode({ code: 'c', codeVerifier: 'v', redirectUri: 'r' })).name).toBe(expected);
  });

  it.each([
    ['wrong audience', { ...good, aud: 'other' }],
    ['wrong issuer', { ...good, iss: 'https://evil.test' }],
    ['expired', { ...good, exp: NOW.getTime() / 1000 - 1 }],
  ])('rejects an ID token with %s', async (_n, claims) => {
    const { c } = client([[200, { id_token: idToken(claims), scope: 'openid' }]]);
    await expect(c.exchangeCode({ code: 'c', codeVerifier: 'v', redirectUri: 'r' })).rejects.toMatchObject({ kind: 'AUTH_REVOKED' });
  });

  it('maps token endpoint failures without leaking response bodies', async () => {
    const { c } = client([
      [400, { error: 'invalid_grant', error_description: 'SECRET-DETAIL' }],
      [503, { error: 'backend' }],
      [200, { access_token: 'at' }],
    ]);
    const e = await c.refreshAccessToken('rt').catch((x) => x);
    expect(e).toMatchObject({ kind: 'AUTH_REVOKED' });
    expect(String(e.message)).not.toContain('SECRET-DETAIL');
    await expect(c.refreshAccessToken('rt')).rejects.toMatchObject({ kind: 'TRANSIENT' });
    await expect(c.refreshAccessToken('rt')).resolves.toBe('at');
  });

  it('revokes a token; network errors are TRANSIENT', async () => {
    const { c, fetchImpl } = client([[200, {}]]);
    await c.revoke('rt');
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe('https://oauth2.googleapis.com/revoke');
    const broken = createGoogleOAuthClient({ clientId: 'x', clientSecret: 'y', now: () => NOW, fetchImpl: async () => Promise.reject(new Error('offline')) });
    await expect(broken.revoke('rt')).rejects.toMatchObject({ kind: 'TRANSIENT' });
  });
});
