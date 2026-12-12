import type { FastifyInstance } from 'fastify';
import { FAILURE_MESSAGES, type Action, type ErrorBody } from '@captains-log/shared';
import { HttpError, ProviderError } from '../../errors';
import { buildJournalIndex } from '../../journal/index-view';
import { loadManifest } from '../../journal/manifest';
import type { JournalStore } from '../../journal/store';
import { saveDateFor } from '../../journal/target';

/**
 * What the owner is told when the index cannot be built: fixed, plain texts, never anything from
 * Google (FR-043 of spec 001). Failures that are not a Google problem fall through to the generic
 * internal error.
 */
function indexFailure(err: unknown): HttpError | unknown {
  if (!(err instanceof ProviderError)) return err;
  const body = (code: ErrorBody['error']['code'], message: string, action: Action): ErrorBody => ({ error: { code, message, action } });
  switch (err.kind) {
    case 'AUTH_REVOKED':
    case 'PERMISSION_DENIED':
      return new HttpError(409, body(err.kind, FAILURE_MESSAGES[err.kind], 'RECONNECT_GOOGLE'));
    case 'QUOTA_EXHAUSTED':
      return new HttpError(503, body('QUOTA_EXHAUSTED', FAILURE_MESSAGES.QUOTA_EXHAUSTED, 'RETRY_LATER'));
    case 'TRANSIENT':
      return new HttpError(503, body('TRANSIENT', 'The journal could not be loaded just now. Please try again.', 'RETRY'));
    default:
      return err;
  }
}

/** GET /api/journal/index: the journal by year and month (specs/005-journal-index, read-only). */
export function registerJournalRoutes(app: FastifyInstance, d: { journal: JournalStore; rootFolderId: () => Promise<string>; now: () => Date }) {
  app.get('/api/journal/index', async () => {
    try {
      const root = await d.rootFolderId();
      const manifest = await loadManifest(d.journal, root);
      const listings = await Promise.all(manifest.years.map(async (y) => [y.folderId, new Set((await d.journal.listChildren(y.folderId)).map((c) => c.id))] as const));
      return buildJournalIndex(manifest, Object.fromEntries(listings), saveDateFor(d.now(), manifest.timezone));
    } catch (err) {
      throw indexFailure(err);
    }
  });
}
