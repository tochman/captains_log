import type { JournalStore } from './store';
import { parseStructure } from './structure';
import { planInsert } from './insertion-planner';
import { loadManifest, saveManifest, withTrustedRevision } from './manifest';

/**
 * Read → plan → write pinned to the read revision (FR-021, FR-027). Returns the confirmed
 * revision; the caller marks the item SAVED only after this resolves (FR-028).
 */
export async function saveEntry(
  store: JournalStore,
  o: { rootFolderId: string; documentId: string; saveDate: string; text: string; operationId: string },
) {
  const manifest = await loadManifest(store, o.rootFolderId);
  const doc = await store.readDocument(o.documentId);
  const plan = planInsert(parseStructure(doc.body), { ...o, chip: manifest.conventions.markerChip });
  const { revisionId } = await store.applyInsert(o.documentId, doc.revisionId, plan);
  await saveManifest(store, o.rootFolderId, {
    ...withTrustedRevision(manifest, o.documentId, revisionId),
    updatedAt: new Date().toISOString(),
  });
  return { revisionId };
}
