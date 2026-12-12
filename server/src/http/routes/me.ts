import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db';
import type { GoogleConnection } from '../../auth/google-connection';

/** GET /api/me — never includes any token or credential (FR-006). */
export function registerMeRoutes(app: FastifyInstance, d: { db: Db; connection: GoogleConnection }) {
  app.get('/api/me', async (req) => {
    await d.connection.verify();
    const { n } = d.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM pending_items WHERE stage LIKE '%_NEEDS_ACTION')
              + (SELECT COUNT(*) FROM document_trust WHERE flagged = 1) AS n`,
      )
      .get() as { n: number };
    return { owner: true, name: req.ownerSession?.displayName ?? null, google: { status: d.connection.status() }, attentionCount: n };
  });
}
