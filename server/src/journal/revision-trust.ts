import type { Clock } from '../clock';
import type { Db } from '../db';
import { ProviderError } from '../errors';
import type { JournalStore } from './store';

interface Row {
  documentId: string;
  flaggedAt: string;
  observedRevisionId: string;
  modifiedTime: string | null;
  modifiedByOwner: number | null;
}

/**
 * Revision trust per journal document (FR-040, FR-041; data-model.md § DocumentTrust).
 * A revision other than the trusted one is checked against Drive's metadata; anything not
 * clearly made by the owner (another account, or unknown) flags the document and pauses saves
 * until the owner acknowledges it. Drive only reports the *last* modifier.
 */
export function createRevisionTrust(db: Db, now: Clock) {
  return {
    async check(store: Pick<JournalStore, 'getRevisionMetadata'>, documentId: string, trustedRevisionId: string | null, revisionId: string) {
      const flagged = db.prepare('SELECT 1 FROM document_trust WHERE document_id = ? AND flagged = 1').get(documentId);
      if (flagged) throw new ProviderError('DOCUMENT_FLAGGED');
      // A revision that was never trusted (a document found by name, or a manifest that was rebuilt)
      // is checked like a changed one: Google is asked who changed it last (FR-041).
      if (trustedRevisionId === revisionId) return;
      const meta = await store.getRevisionMetadata(documentId);
      if (meta.modifiedByOwner === true) return;
      db.prepare(
        `INSERT INTO document_trust (document_id, flagged, flagged_at, observed_revision_id, modified_time, modified_by_owner, acknowledged_at)
         VALUES (?, 1, ?, ?, ?, ?, NULL)
         ON CONFLICT (document_id) DO UPDATE SET flagged = 1, flagged_at = excluded.flagged_at, observed_revision_id = excluded.observed_revision_id,
           modified_time = excluded.modified_time, modified_by_owner = excluded.modified_by_owner, acknowledged_at = NULL`,
      ).run(documentId, now().toISOString(), revisionId, meta.modifiedTime ?? null, meta.modifiedByOwner === null ? null : 0);
      throw new ProviderError('DOCUMENT_FLAGGED');
    },

    /** GET /flags: metadata only, never content. */
    flags() {
      const rows = db
        .prepare(
          `SELECT document_id AS documentId, flagged_at AS flaggedAt, observed_revision_id AS observedRevisionId,
                  modified_time AS modifiedTime, modified_by_owner AS modifiedByOwner
             FROM document_trust WHERE flagged = 1 ORDER BY flagged_at`,
        )
        .all() as Row[];
      return rows.map((r) => ({ ...r, modifiedByOwner: r.modifiedByOwner === null ? null : r.modifiedByOwner === 1, historyMayBeIncomplete: true as const }));
    },

    /** The revision the owner would be trusting by reviewing this document; null when it is not flagged. */
    observed(documentId: string): { observedRevisionId: string } | null {
      const row = db.prepare('SELECT observed_revision_id AS r FROM document_trust WHERE document_id = ? AND flagged = 1').get(documentId) as { r: string } | undefined;
      return row ? { observedRevisionId: row.r } : null;
    },

    /** "I've reviewed this": clears the flag; the caller trusts the returned revision. */
    acknowledge(documentId: string): { observedRevisionId: string } | null {
      const row = db.prepare('SELECT observed_revision_id AS r FROM document_trust WHERE document_id = ? AND flagged = 1').get(documentId) as { r: string } | undefined;
      if (!row) return null;
      db.prepare('UPDATE document_trust SET flagged = 0, acknowledged_at = ? WHERE document_id = ?').run(now().toISOString(), documentId);
      return { observedRevisionId: row.r };
    },
  };
}

export type RevisionTrust = ReturnType<typeof createRevisionTrust>;
