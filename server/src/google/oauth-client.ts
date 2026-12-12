import { ProviderError } from '../errors';
import type { Clock } from '../clock';
import type { GoogleOAuth } from '../auth/oauth';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
// Google reports the basic scopes by their long names.
const SCOPE_ALIASES: Record<string, string> = {
  'https://www.googleapis.com/auth/userinfo.email': 'email',
  'https://www.googleapis.com/auth/userinfo.profile': 'profile',
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Real Google OAuth adapter. Provider response bodies never reach errors or logs (FR-043). */
export function createGoogleOAuthClient(o: { clientId: string; clientSecret: string; now: Clock; fetchImpl?: FetchLike }): GoogleOAuth {
  const fetchImpl = o.fetchImpl ?? ((u, i) => fetch(u, i));

  async function post(url: string, form: Record<string, string>) {
    let res: Response;
    try {
      res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    } catch {
      throw new ProviderError('TRANSIENT');
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return body;
    if (res.status === 400 || res.status === 401) throw new ProviderError('AUTH_REVOKED');
    throw new ProviderError(res.status === 429 ? 'QUOTA_EXHAUSTED' : 'TRANSIENT');
  }

  /**
   * The ID token comes straight from Google's token endpoint over TLS, so per Google's OpenID
   * Connect guide its signature need not be re-verified; the claims still are.
   */
  function identityFrom(idToken: unknown) {
    try {
      const claims = JSON.parse(Buffer.from(String(idToken).split('.')[1]!, 'base64url').toString('utf8'));
      if (ISSUERS.includes(claims.iss) && claims.aud === o.clientId && claims.exp * 1000 > o.now().getTime() && typeof claims.sub === 'string') {
        const name = typeof claims.name === 'string' ? claims.name.trim().slice(0, 100) : '';
        return { sub: claims.sub as string, name: name || null };
      }
    } catch {
      // fall through
    }
    throw new ProviderError('AUTH_REVOKED');
  }

  return {
    authorizeUrl({ state, codeChallenge, redirectUri, scopes, offline }) {
      const u = new URL(AUTH_URL);
      // No include_granted_scopes: the grant must hold exactly the requested scopes (FR-005), not
      // also those from sign-in.
      for (const [k, v] of Object.entries({
        client_id: o.clientId,
        response_type: 'code',
        scope: scopes.join(' '),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        ...(offline ? { access_type: 'offline', prompt: 'consent' } : {}),
        redirect_uri: redirectUri,
      })) {
        u.searchParams.set(k, v);
      }
      return u.toString();
    },
    async exchangeCode({ code, codeVerifier, redirectUri }) {
      const body = await post(TOKEN_URL, {
        grant_type: 'authorization_code',
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        client_id: o.clientId,
        client_secret: o.clientSecret,
      });
      return {
        ...identityFrom(body.id_token),
        scopes: String(body.scope ?? '').split(' ').filter(Boolean).map((s) => SCOPE_ALIASES[s] ?? s),
        refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : null,
      };
    },
    async refreshAccessToken(refreshToken) {
      const body = await post(TOKEN_URL, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: o.clientId, client_secret: o.clientSecret });
      return String(body.access_token);
    },
    async revoke(token) {
      await post(REVOKE_URL, { token });
    },
  };
}
