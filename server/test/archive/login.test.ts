import { describe, it, expect } from 'vitest';
import type { GoogleOAuth } from '../../src/auth/oauth';
import { ProviderError } from '../../src/errors';
import { callbackResult, checkGrant, signInOnThisComputer, scopesFor } from '../../src/archive/login';

describe('what the sign-in asks for (FR-A01)', () => {
  it('asks for read-only Docs to look, and adds the app\'s own file access only to write', () => {
    expect(scopesFor(false)).toEqual(['openid', 'https://www.googleapis.com/auth/documents.readonly']);
    expect(scopesFor(true)).toEqual(['openid', 'https://www.googleapis.com/auth/documents.readonly', 'https://www.googleapis.com/auth/drive.file']);
    expect([...scopesFor(true), ...scopesFor(false)].some((s) => /\/auth\/(documents|drive)$/.test(s))).toBe(false); // never full Docs or Drive
  });
});

describe('the redirect Google sends back', () => {
  it('accepts the code only with the state that was issued', () => {
    expect(callbackResult('/callback?code=abc&state=s1', 's1')).toEqual({ code: 'abc' });
    expect(callbackResult('/callback?code=abc&state=other', 's1')).toMatchObject({ error: expect.stringMatching(/state/) });
    expect(callbackResult('/callback?code=abc', 's1')).toMatchObject({ error: expect.any(String) });
  });
  it('reports a refusal by Google, and ignores other paths', () => {
    expect(callbackResult('/callback?error=access_denied&state=s1', 's1')).toMatchObject({ error: expect.stringMatching(/access_denied/) });
    expect(callbackResult('/favicon.ico', 's1')).toBeNull();
  });
});

describe('who signed in, and what they allowed', () => {
  const grant = (o: Partial<{ sub: string; scopes: string[] }> = {}) => ({ sub: 'owner', scopes: scopesFor(true), ...o });
  it('is fine for the owner with every scope asked for', () => {
    expect(checkGrant(grant(), 'owner', true)).toBeNull();
  });
  it('refuses another Google account (FR-A11)', () => {
    expect(checkGrant(grant({ sub: 'someone-else' }), 'owner', true)).toMatch(/not the owner/i);
  });
  it('refuses when a scope was left unticked on the consent screen', () => {
    expect(checkGrant(grant({ scopes: ['openid', 'https://www.googleapis.com/auth/drive.file'] }), 'owner', true)).toMatch(/documents\.readonly/);
    expect(checkGrant(grant({ scopes: scopesFor(false) }), 'owner', true)).toMatch(/drive\.file/);
    expect(checkGrant(grant({ scopes: scopesFor(false) }), 'owner', false)).toBeNull();
  });
});

describe('signing in through the loopback address', () => {
  function stub(o: { sub?: string; refreshToken?: string | null; scopes?: string[] } = {}) {
    let seen: { redirectUri: string; scopes: string[]; offline: boolean } | null = null;
    const oauth: GoogleOAuth = {
      authorizeUrl: (a) => ((seen = a), `https://google.test/auth?state=${a.state}`),
      exchangeCode: async () => ({ sub: o.sub ?? 'owner', name: null, scopes: o.scopes ?? scopesFor(true), refreshToken: o.refreshToken === undefined ? 'rt-1' : o.refreshToken }),
      refreshAccessToken: async (rt) => `at-for-${rt}`,
      revoke: async () => {},
    };
    return { oauth, seen: () => seen! };
  }
  // The "browser": opens the address it is given and follows Google's redirect straight back.
  const browser = (oauth: ReturnType<typeof stub>, query: (state: string) => string) => async (url: string) => {
    const state = new URL(url).searchParams.get('state')!;
    const base = new URL(oauth.seen().redirectUri);
    setTimeout(() => void fetch(`${base.origin}${base.pathname}?${query(state)}`), 20);
  };

  it('signs in on 127.0.0.1 and hands back a way to get access tokens, kept in memory', async () => {
    const s = stub();
    const session = await signInOnThisComputer({ oauth: s.oauth, ownerSub: 'owner', write: true, port: 0, openBrowser: browser(s, (st) => `code=c1&state=${st}`), timeoutMs: 5000 });
    expect(s.seen().redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    expect(s.seen().offline).toBe(true);
    expect(await session.accessToken()).toBe('at-for-rt-1');
  });

  it('rejects the wrong account, and a missing refresh token', async () => {
    const wrong = stub({ sub: 'intruder' });
    await expect(signInOnThisComputer({ oauth: wrong.oauth, ownerSub: 'owner', write: true, port: 0, openBrowser: browser(wrong, (st) => `code=c1&state=${st}`), timeoutMs: 5000 })).rejects.toThrow(/not the owner/i);
    const none = stub({ refreshToken: null });
    await expect(signInOnThisComputer({ oauth: none.oauth, ownerSub: 'owner', write: true, port: 0, openBrowser: browser(none, (st) => `code=c1&state=${st}`), timeoutMs: 5000 })).rejects.toThrow(/refresh/i);
  });

  it('fails on a wrong state, on a refusal, and when nobody answers', async () => {
    const a = stub();
    await expect(signInOnThisComputer({ oauth: a.oauth, ownerSub: 'owner', write: false, port: 0, openBrowser: browser(a, () => 'code=c1&state=forged'), timeoutMs: 5000 })).rejects.toThrow(/state/);
    const b = stub();
    await expect(signInOnThisComputer({ oauth: b.oauth, ownerSub: 'owner', write: false, port: 0, openBrowser: browser(b, (st) => `error=access_denied&state=${st}`), timeoutMs: 5000 })).rejects.toThrow(/access_denied/);
    const c = stub();
    await expect(signInOnThisComputer({ oauth: c.oauth, ownerSub: 'owner', write: false, port: 0, openBrowser: async () => {}, timeoutMs: 100 })).rejects.toThrow(/no answer/i);
  });

  it('turns a failed token exchange into a plain error', async () => {
    const s = stub();
    s.oauth.exchangeCode = async () => {
      throw new ProviderError('AUTH_REVOKED');
    };
    await expect(signInOnThisComputer({ oauth: s.oauth, ownerSub: 'owner', write: false, port: 0, openBrowser: browser(s, (st) => `code=c1&state=${st}`), timeoutMs: 5000 })).rejects.toThrow(/Google refused/);
  });
});
