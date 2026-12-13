import { ProviderError, RevisionConflict, SaveNotConfirmed } from '../errors';
import { verifyEntry } from './verify-entry';
import type { JournalStore } from './store';
import { parseStructure } from './structure';
import { planInsert } from './insertion-planner';
import { loadManifest, saveManifest, withTrustedRevision } from './manifest';
import { saveDateFor } from './target';
import type { RevisionTrust } from './revision-trust';

const MAX_REPLANS = 3; // research.md §R3

function confirm(v: ReturnType<typeof verifyEntry>) {
  if (!v.ok) throw new SaveNotConfirmed(v.reason);
}

/**
 * Read → reconcile → plan → write pinned to the read revision (FR-021, FR-027, FR-036).
 * If the operation's named range already exists, an earlier attempt landed: nothing is written
 * again. The caller marks the item SAVED only after this resolves (FR-028).
 */
export async function saveEntry(
  store: JournalStore,
  o: {
    rootFolderId: string;
    documentId: string;
    saveDate: string;
    text: string;
    operationId: string;
    trust: Pick<RevisionTrust, 'check'>;
    /**
     * The clock, to tell today's entry from one for another date (spec 009): today's goes at the top with the strict
     * checks, any other date is placed among the days that are there. Without it every entry is treated as today's.
     */
    now?: () => Date;
  },
) {
  const manifest = await loadManifest(store, o.rootFolderId);
  // The journal's own "today", in the time zone recorded with it.
  const mode = o.now && o.saveDate !== saveDateFor(o.now(), manifest.timezone) ? ('dated' as const) : ('latest' as const);
  const trusted = manifest.years.flatMap((y) => y.months).find((m) => m.documentId === o.documentId)?.lastTrustedRevisionId ?? null;
  let refusedAt: string | null = null; // the revision our last write was refused against
  for (let attempt = 1; ; attempt++) {
    const doc = await store.readDocument(o.documentId);
    // Docs answers a stale revision and an invalid request with the same 400. If the document is
    // still at the revision we wrote against, it was not stale: do not retry a bad request.
    if (refusedAt !== null && doc.revisionId === refusedAt) throw new ProviderError('UNKNOWN');
    let revisionId = doc.revisionId;
    // Before every write (FR-040). A re-plan after our own conflict compares against the same trust.
    await o.trust.check(store, o.documentId, trusted, doc.revisionId);
    const reconciled = doc.namedRanges.includes(`cl-op-${o.operationId}`);
    if (reconciled) confirm(verifyEntry(doc, o)); // an earlier attempt landed: it still has to be there
    else {
      const plan = planInsert(parseStructure(doc.body), { saveDate: o.saveDate, text: o.text, operationId: o.operationId, mode, chip: manifest.conventions.markerChip });
      try {
        ({ revisionId } = await store.applyInsert(o.documentId, doc.revisionId, plan));
      } catch (e) {
        if (e instanceof RevisionConflict && attempt < MAX_REPLANS) {
          refusedAt = doc.revisionId;
          continue;
        }
        throw e;
      }
      // Google's "done" is not proof: read the document again and look for the entry before it counts as saved.
      confirm(verifyEntry(await store.readDocument(o.documentId), o));
    }
    await saveManifest(store, o.rootFolderId, { ...withTrustedRevision(manifest, o.documentId, revisionId), updatedAt: new Date().toISOString() });
    return { revisionId, reconciled };
  }
}
