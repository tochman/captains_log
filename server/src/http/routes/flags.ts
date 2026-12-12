import type { FastifyInstance } from 'fastify';
import { HttpError } from '../../errors';
import type { RevisionTrust } from '../../journal/revision-trust';
import type { JournalStore } from '../../journal/store';
import { loadManifest, saveManifest, withTrustedRevision } from '../../journal/manifest';
import type { PendingStore } from '../../pending/store';
import type { JournalLock } from '../../journal/lock';

/** Unexpected-change flags (contracts/http-api.md § Flags & info, FR-041). */
export function registerFlagRoutes(
  app: FastifyInstance,
  d: {
    trust: RevisionTrust;
    journal: JournalStore;
    rootFolderId: () => Promise<string>;
    pending: PendingStore;
    retry: (id: string) => unknown;
    /** The same lock the save step uses: the manifest has one writer. */
    journalLock: JournalLock;
  },
) {
  app.get('/api/flags', async () =>
    d.trust
      .flags()
      .map((f) => ({
        documentId: f.documentId,
        flaggedAt: f.flaggedAt,
        modifiedTime: f.modifiedTime,
        modifiedByOwner: f.modifiedByOwner,
        historyMayBeIncomplete: f.historyMayBeIncomplete,
      })),
  );

  app.post<{ Params: { documentId: string } }>(
    '/api/flags/:documentId/acknowledge',
    async (req, reply) => {
      const { documentId } = req.params;
      const observed = d.trust.observed(documentId);
      if (!observed)
        throw new HttpError(404, {
          error: {
            code: 'NOT_FOUND',
            message: 'There is nothing to review for this document.',
            action: 'NONE',
          },
        });
      // Record the new trusted revision first and clear the flag only once that is stored: if it
      // fails the flag stays, and the same tap can be tried again.
      await d.journalLock.run(async () => {
        const root = await d.rootFolderId();
        const m = await loadManifest(d.journal, root);
        await saveManifest(d.journal, root, {
          ...withTrustedRevision(m, documentId, observed.observedRevisionId),
          updatedAt: new Date().toISOString(),
        });
      });
      d.trust.acknowledge(documentId);
      for (const item of d.pending.listActive()) {
        if (item.lastFailure === 'DOCUMENT_FLAGGED' && item.targetDocumentId === documentId)
          d.retry(item.id);
      }
      return reply.code(204).send();
    },
  );
}
