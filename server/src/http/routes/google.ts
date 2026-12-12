import type { FastifyInstance } from 'fastify';
import { createFlowStore, pkcePair } from '../../auth/oauth';
import { hasExactScopes, REQUIRED_SCOPES, type GoogleConnection } from '../../auth/google-connection';
import { appReturn, badRequest, CallbackQuery, forbidden, type AuthDeps } from './auth';

const STATE_TTL_MS = 10 * 60_000;

/**
 * The Drive grant is separate and incremental (FR-004). The signed-in app asks for the URL and
 * opens it in Custom Tabs; the callback (which arrives without the app's cookie) is authenticated
 * by the single-use state issued to that session, plus PKCE.
 */
export function registerGoogleRoutes(app: FastifyInstance, d: AuthDeps & { connection: GoogleConnection; ensureRoot: () => Promise<string> }) {
  const redirectUri = `${d.publicUrl}/api/auth/google/callback`;
  const states = createFlowStore<{ verifier: string }>(d.now, STATE_TTL_MS);
  const back = (result: string) => appReturn(d.publicUrl, `google=${result}`);

  app.post('/api/google/connect/start', async () => {
    const { verifier, challenge } = pkcePair();
    const state = states.issue({ verifier });
    return { url: d.oauth.authorizeUrl({ state, codeChallenge: challenge, redirectUri, scopes: [...REQUIRED_SCOPES], offline: true }) };
  });

  app.get('/api/auth/google/callback', async (req, reply) => {
    const q = CallbackQuery.safeParse(req.query).data ?? {};
    const flow = states.consume(q.state);
    if (!flow) throw badRequest();
    if (q.error) return reply.redirect(back('cancelled'));
    if (!q.code) throw badRequest();
    const grant = await d.oauth.exchangeCode({ code: q.code, codeVerifier: flow.verifier, redirectUri }).catch(() => {
      throw badRequest();
    });
    if (grant.sub !== d.ownerSub) {
      if (grant.refreshToken) await d.oauth.revoke(grant.refreshToken).catch(() => {});
      throw forbidden();
    }
    if (!grant.refreshToken || !hasExactScopes(grant.scopes)) {
      if (grant.refreshToken) await d.oauth.revoke(grant.refreshToken).catch(() => {});
      return reply.redirect(back('error'));
    }
    d.connection.store({ refreshToken: grant.refreshToken, scopes: grant.scopes });
    try {
      await d.ensureRoot();
    } catch {
      return reply.redirect(back('setup-failed')); // retried automatically on next use
    }
    return reply.redirect(back('connected'));
  });

  app.delete('/api/google/connection', async (_req, reply) => {
    const { revokedAtGoogle } = await d.connection.disconnect();
    return revokedAtGoogle ? reply.code(204).send() : reply.code(200).send({ revokedAtGoogle });
  });
}
