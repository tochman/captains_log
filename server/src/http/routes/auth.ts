import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Clock } from '../../clock';
import type { SessionStore } from '../../auth/sessions';
import { createFlowStore, pkcePair, type GoogleOAuth } from '../../auth/oauth';
import { HttpError } from '../../errors';
import { readCookie, SESSION_COOKIE } from '../app';

// `profile` only for the display name in the header (owner decision, 2026-12-11).
const SIGNIN_SCOPES = ['openid', 'email', 'profile'];
const STATE_TTL_MS = 10 * 60_000;
const APP_CODE_TTL_MS = 60_000; // FR-003: the only credential ever in a URL, single-use, 60 s
const SESSION_MAX_AGE_S = 90 * 86_400;

export const CallbackQuery = z.object({ state: z.string().optional(), code: z.string().optional(), error: z.string().optional() });

export const badRequest = () =>
  new HttpError(400, { error: { code: 'VALIDATION', message: 'This sign-in link is no longer valid. Please start again.', action: 'SIGN_IN' } });
export const forbidden = () =>
  new HttpError(403, { error: { code: 'FORBIDDEN', message: 'This Google account is not allowed to use this journal.', action: 'NONE' } });

/** Every session cookie is HttpOnly, Secure and SameSite=Strict, in every environment (FR-042). */
const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

export interface AuthDeps {
  publicUrl: string;
  oauth: GoogleOAuth;
  ownerSub: string;
  now: Clock;
}

export const appReturn = (publicUrl: string, query: string) => `${publicUrl}/app/oauth-return?${query}`;

/** contracts/http-api.md § Auth & Google: owner sign-in. */
export function registerAuthRoutes(app: FastifyInstance, d: AuthDeps & { sessions: SessionStore }) {
  const redirectUri = `${d.publicUrl}/api/auth/signin/callback`;
  const states = createFlowStore<{ verifier: string }>(d.now, STATE_TTL_MS);
  const appCodes = createFlowStore<{ name: string | null }>(d.now, APP_CODE_TTL_MS);

  app.get('/api/auth/signin/start', async (_req, reply: FastifyReply) => {
    const { verifier, challenge } = pkcePair();
    const state = states.issue({ verifier });
    return reply.redirect(d.oauth.authorizeUrl({ state, codeChallenge: challenge, redirectUri, scopes: SIGNIN_SCOPES, offline: false }));
  });

  app.get('/api/auth/signin/callback', async (req, reply) => {
    const q = CallbackQuery.safeParse(req.query).data ?? {};
    const flow = states.consume(q.state);
    if (!flow) throw badRequest();
    if (q.error) return reply.redirect(appReturn(d.publicUrl, 'error=cancelled'));
    if (!q.code) throw badRequest();
    const identity = await d.oauth.exchangeCode({ code: q.code, codeVerifier: flow.verifier, redirectUri }).catch(() => {
      throw badRequest();
    });
    if (identity.sub !== d.ownerSub) throw forbidden();
    return reply.redirect(appReturn(d.publicUrl, `code=${appCodes.issue({ name: identity.name })}`));
  });

  app.post('/api/auth/session', async (req, reply) => {
    const code = (req.body as { code?: unknown } | undefined)?.code;
    const flow = typeof code === 'string' ? appCodes.consume(code) : undefined;
    if (!flow) {
      throw new HttpError(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign-in expired. Please sign in again.', action: 'SIGN_IN' } });
    }
    const { token } = d.sessions.create(flow.name);
    return reply.header('set-cookie', cookie(token, SESSION_MAX_AGE_S)).code(204).send();
  });

  app.post('/api/auth/signout', async (req, reply) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) d.sessions.revoke(token);
    return reply.header('set-cookie', cookie('', 0)).code(204).send();
  });
}
