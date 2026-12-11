export type AppLink =
  | { kind: 'signin'; code: string }
  | { kind: 'signin-cancelled' }
  | { kind: 'google'; result: 'connected' | 'cancelled' | 'error' | 'setup-failed' };

const GOOGLE_RESULTS = ['connected', 'cancelled', 'error', 'setup-failed'] as const;

/** Accept only our own verified return path (https://<server>/app/oauth-return); ignore anything else. */
export function parseAppLink(url: string, baseUrl: string): AppLink | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.origin !== new URL(baseUrl).origin || u.pathname !== '/app/oauth-return') return null;
  const code = u.searchParams.get('code');
  if (code) return { kind: 'signin', code };
  if (u.searchParams.get('error')) return { kind: 'signin-cancelled' };
  const result = GOOGLE_RESULTS.find((r) => r === u.searchParams.get('google'));
  return result ? { kind: 'google', result } : null;
}
