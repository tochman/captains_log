import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pkcePair, randomToken, type GoogleOAuth } from '../auth/oauth';

const DOCS_READ = 'https://www.googleapis.com/auth/documents.readonly';
const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';

/** Read-only Docs to look at the archive; the app's own file access only when writing (FR-A01). Never full Docs or Drive. */
export const scopesFor = (write: boolean) => ['openid', DOCS_READ, ...(write ? [DRIVE_FILE] : [])];

/** The parsed redirect from Google: the code, an error, or null for a path that is not the callback. */
export function callbackResult(requestUrl: string, expectedState: string): { code: string } | { error: string } | null {
  const u = new URL(requestUrl, 'http://127.0.0.1');
  if (u.pathname !== '/callback') return null;
  const refusal = u.searchParams.get('error');
  if (refusal) return { error: `Google did not allow it (${refusal})` };
  if (u.searchParams.get('state') !== expectedState) return { error: 'the state in the answer does not match the one sent' };
  const code = u.searchParams.get('code');
  return code ? { code } : { error: 'the answer had no code' };
}

/** Why a sign-in is not acceptable, or null (FR-A11). */
export function checkGrant(g: { sub: string; scopes: string[] }, ownerSub: string, write: boolean): string | null {
  if (g.sub !== ownerSub) return 'the signed-in Google account is not the owner';
  const missing = scopesFor(write).filter((s) => s !== 'openid' && !g.scopes.includes(s));
  return missing.length ? `these permissions were not granted: ${missing.map((s) => s.split('/').pop()).join(', ')}` : null;
}

export interface Session {
  /** A fresh access token. Tokens live in memory only (FR-A11). */
  accessToken: () => Promise<string>;
}

/**
 * Sign in as the owner through a browser on this computer. Google sends the answer to
 * http://127.0.0.1:<port>/callback, which this process listens on for that one answer.
 */
export async function signInOnThisComputer(o: {
  oauth: GoogleOAuth;
  ownerSub: string;
  write: boolean;
  port: number;
  openBrowser: (url: string) => Promise<void>;
  timeoutMs?: number;
  announce?: (line: string) => void;
}): Promise<Session> {
  const state = randomToken();
  const { verifier, challenge } = pkcePair();
  let server: Server | undefined;
  let timer: NodeJS.Timeout | undefined;
  let redirect = '';

  const answer = new Promise<{ code: string }>((resolve, reject) => {
    server = createServer((req, res) => {
      const result = callbackResult(req.url ?? '/', state);
      if (!result) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead('error' in result ? 400 : 200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('error' in result ? 'Sign-in failed. You can close this tab.' : 'Signed in. You can close this tab and go back to the terminal.');
      if ('error' in result) reject(new Error(result.error));
      else resolve(result);
    });
    server.once('error', (e) => reject(new Error(`cannot listen on 127.0.0.1:${o.port} (${(e as NodeJS.ErrnoException).code ?? 'error'})`)));
    timer = setTimeout(() => reject(new Error('no answer from the browser')), o.timeoutMs ?? 300_000);
    server.listen(o.port, '127.0.0.1', () => {
      const redirectUri = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/callback`;
      const url = o.oauth.authorizeUrl({ state, codeChallenge: challenge, redirectUri, scopes: scopesFor(o.write), offline: true });
      o.announce?.(`Waiting for you to sign in with Google (redirect address ${redirectUri})`);
      o.openBrowser(url).catch(reject);
      redirect = redirectUri;
    });
  });

  try {
    const { code } = await answer;
    let grant;
    try {
      grant = await o.oauth.exchangeCode({ code, codeVerifier: verifier, redirectUri: redirect });
    } catch {
      throw new Error('Google refused the sign-in code');
    }
    const problem = checkGrant(grant, o.ownerSub, o.write);
    if (problem) throw new Error(problem);
    if (!grant.refreshToken) throw new Error('Google gave no refresh token');
    const refreshToken = grant.refreshToken;
    return { accessToken: () => o.oauth.refreshAccessToken(refreshToken) };
  } finally {
    clearTimeout(timer);
    server?.close();
    server?.closeAllConnections();
  }
}
