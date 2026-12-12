import { createHash, randomBytes } from 'node:crypto';
import type { Clock } from '../clock';

/** Port for Google's OAuth 2.0 / OpenID Connect endpoints (real: google/oauth-client.ts). */
export interface GoogleOAuth {
  /**
   * `offline`: the flow needs a refresh token (Drive connection). Google then always shows the
   * consent screen, because it returns a refresh token only on consent. Sign-in needs identity only.
   */
  authorizeUrl(o: { state: string; codeChallenge: string; redirectUri: string; scopes: string[]; offline: boolean }): string;
  /**
   * Throws ProviderError on any failure; returns the verified `sub`, the display name (only with
   * the `profile` scope) and the scopes actually granted.
   */
  exchangeCode(o: { code: string; codeVerifier: string; redirectUri: string }): Promise<{
    sub: string;
    name: string | null;
    scopes: string[];
    refreshToken: string | null;
  }>;
  refreshAccessToken(refreshToken: string): Promise<string>;
  revoke(token: string): Promise<void>;
}

export const randomToken = () => randomBytes(32).toString('base64url');

export function pkcePair() {
  const verifier = randomToken();
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

/**
 * Single-use, short-lived values: OAuth `state` (with its PKCE verifier) and the App Link code.
 * ponytail: in memory, so a server restart aborts in-flight sign-ins; the owner just taps again.
 */
export function createFlowStore<T>(now: Clock, ttlMs: number) {
  const items = new Map<string, { data: T; expiresAt: number }>();
  return {
    issue(data: T) {
      const t = now().getTime();
      for (const [k, v] of items) if (v.expiresAt <= t) items.delete(k);
      const token = randomToken();
      items.set(token, { data, expiresAt: t + ttlMs });
      return token;
    },
    consume(token: string | undefined): T | null {
      const item = token === undefined ? undefined : items.get(token);
      if (!item) return null;
      items.delete(token!);
      return item.expiresAt > now().getTime() ? item.data : null;
    },
  };
}
