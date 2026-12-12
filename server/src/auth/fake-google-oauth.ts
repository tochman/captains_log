import { createHash, randomBytes } from 'node:crypto';
import { ProviderError } from '../errors';
import type { GoogleOAuth } from './oauth';

const s256 = (v: string) => createHash('sha256').update(v).digest('base64url');

/**
 * A fake Google authorization server for tests and local development (quickstart: fake Google).
 * Validates PKCE, redirect URI and single-use codes like Google does. Never used in production:
 * config requires real Google credentials there.
 */
export function createFakeGoogleOAuth(consentUrl = 'https://accounts.fake-google.test/o/oauth2/v2/auth') {
  const codes = new Map<string, { challenge: string; redirectUri: string; sub: string; name: string | null; scopes: string[] }>();
  const revoked = new Set<string>();
  const revokeCalls: string[] = [];
  const issued: string[] = [];
  let failRevoke = false;

  const oauth: GoogleOAuth = {
    authorizeUrl(o) {
      const u = new URL(consentUrl);
      u.searchParams.set('state', o.state);
      u.searchParams.set('code_challenge', o.codeChallenge);
      u.searchParams.set('code_challenge_method', 'S256');
      u.searchParams.set('redirect_uri', o.redirectUri);
      u.searchParams.set('scope', o.scopes.join(' '));
      u.searchParams.set('offline', String(o.offline));
      return u.toString();
    },
    async exchangeCode({ code, codeVerifier, redirectUri }) {
      const c = codes.get(code);
      codes.delete(code);
      if (!c || c.redirectUri !== redirectUri || s256(codeVerifier) !== c.challenge) throw new ProviderError('AUTH_REVOKED');
      const wantsDrive = c.scopes.some((s) => s.endsWith('/drive.file'));
      const refreshToken = wantsDrive ? `rt-${randomBytes(6).toString('hex')}` : null;
      if (refreshToken) issued.push(refreshToken);
      return { sub: c.sub, name: c.name, scopes: c.scopes, refreshToken };
    },
    async refreshAccessToken(rt) {
      if (revoked.has(rt)) throw new ProviderError('AUTH_REVOKED');
      return `at-${rt}`;
    },
    async revoke(rt) {
      revokeCalls.push(rt);
      if (failRevoke) throw new ProviderError('TRANSIENT');
      revoked.add(rt);
    },
  };

  return {
    oauth,
    revokeCalls,
    /** The owner removes the app's access in their Google account settings. */
    revokeExternally: () => issued.forEach((t) => revoked.add(t)),
    failRevoke: () => (failRevoke = true),
    /** Simulate the owner consenting in Custom Tabs; returns the callback query Google would send. */
    consent(authorizeUrl: string, o: { sub: string; name?: string; scopes?: string[] }) {
      const u = new URL(authorizeUrl);
      const code = `code-${randomBytes(6).toString('hex')}`;
      codes.set(code, {
        challenge: u.searchParams.get('code_challenge')!,
        redirectUri: u.searchParams.get('redirect_uri')!,
        sub: o.sub,
        name: o.name ?? null,
        scopes: o.scopes ?? u.searchParams.get('scope')!.split(' '),
      });
      return `code=${code}&state=${encodeURIComponent(u.searchParams.get('state')!)}`;
    },
  };
}
