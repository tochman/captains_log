import Fastify, { type FastifyInstance } from 'fastify';
import type { ErrorBody } from '@captains-log/shared';
import type { SessionStore } from '../auth/sessions';
import type { Logger } from '../log';
import { HttpError } from '../errors';

declare module 'fastify' {
  interface FastifyInstance {
    registeredRoutes: { method: string; url: string }[];
  }
  interface FastifyRequest {
    /** Set by the session guard on every authenticated /api request. */
    ownerSession: { idHash: string; displayName: string | null } | null;
  }
}

export const SESSION_COOKIE = 'cl_session';

export function readCookie(header: string | undefined, name: string) {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

const unauthenticated: ErrorBody = {
  error: { code: 'UNAUTHENTICATED', message: 'Please sign in to continue.', action: 'SIGN_IN' },
};

export async function buildApp(deps: {
  sessions: SessionStore;
  logger: Logger;
  /** Production: trust the TLS-terminating proxy, refuse plain HTTP, send HSTS (FR-042). */
  production?: boolean;
  publicUrl?: string;
  register?: (app: FastifyInstance) => void | Promise<void>;
}) {
  const app = Fastify({ loggerInstance: deps.logger, bodyLimit: 26 * 1024 * 1024, trustProxy: deps.production ?? false });
  app.decorate('registeredRoutes', []);
  app.decorateRequest('ownerSession', null);
  app.addHook('onRoute', (r) => {
    for (const method of [r.method].flat()) if (method !== 'HEAD') app.registeredRoutes.push({ method, url: r.url });
  });

  // A request with an empty body has nothing to parse. Capacitor's native HTTP layer sends some
  // body-less POST/DELETE requests with a Content-Type anyway, which Fastify would refuse (400/415)
  // before the route runs. Routes that need a body still refuse a missing one themselves.
  // Per HTTP/1.1 a request with neither Content-Length nor Transfer-Encoding has no body either.
  app.addHook('onRequest', async (req) => {
    const length = req.headers['content-length'];
    const noBody = !req.headers['transfer-encoding'] && (length === undefined || length === '0');
    if (noBody) delete req.headers['content-type'];
  });

  if (deps.production) {
    app.addHook('onRequest', async (req, reply) => {
      if (req.protocol !== 'https') return reply.redirect(`${deps.publicUrl}${req.url}`, 308);
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    });
  }

  // Owner-session guard on every /api route except the sign-in flow (FR-001).
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/auth/')) return;
    req.ownerSession = deps.sessions.verify(readCookie(req.headers.cookie, SESSION_COOKIE));
    if (!req.ownerSession) return reply.code(401).send(unauthenticated);
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.statusCode).send(err.body);
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 413) {
      return reply.code(413).send({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The recording is too large.', action: 'NONE' } });
    }
    if (status && status >= 400 && status < 500) {
      return reply.code(status).send({ error: { code: 'VALIDATION', message: 'The request was not valid.', action: 'NONE' } });
    }
    req.log.error({ err }, 'unhandled');
    return reply.code(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.', action: 'RETRY' } });
  });

  await deps.register?.(app as unknown as FastifyInstance);
  await app.ready();
  return app;
}
