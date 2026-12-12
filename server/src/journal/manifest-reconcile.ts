import type { Clock } from '../clock';
import { ProviderError } from '../errors';
import type { JournalStore } from './store';
import { newManifest, saveManifest, type Manifest } from './manifest';
import { monthlyDocumentTitle } from './target';

/**
 * Rebuild a missing, malformed or invalid manifest from what is actually in the root folder:
 * only app-created items are visible under drive.file, and only names that follow
 * data-model.md § Drive naming count. Two items claiming the same year or month cannot be
 * reconciled safely, so the save stops (FR-031). Trusted revisions are unknown afterwards.
 */
export async function rebuildManifest(store: JournalStore, rootFolderId: string, o: { timezone: string; now: Clock }): Promise<Manifest> {
  const years: Manifest['years'] = [];
  for (const folder of await store.listChildren(rootFolderId)) {
    if (folder.kind !== 'folder' || !/^\d{4}$/.test(folder.name)) continue;
    if (years.some((y) => y.year === +folder.name)) throw new ProviderError('STRUCTURE_AMBIGUOUS');
    const months: Manifest['years'][number]['months'] = [];
    for (const doc of await store.listChildren(folder.id)) {
      const m = /^(\d{4})-(\d{2}) /.exec(doc.name);
      if (doc.kind !== 'document' || !m || m[1] !== folder.name || +m[2]! < 1 || +m[2]! > 12) continue;
      if (doc.name !== monthlyDocumentTitle(`${m[1]}-${m[2]}-01`)) continue;
      if (months.some((x) => x.month === +m[2]!)) throw new ProviderError('STRUCTURE_AMBIGUOUS');
      months.push({ month: +m[2]!, documentId: doc.id, lastTrustedRevisionId: null });
    }
    years.push({ year: +folder.name, folderId: folder.id, months: months.sort((a, b) => a.month - b.month) });
  }
  years.sort((a, b) => a.year - b.year);
  // The active pointer moves only to a document that was read successfully (data-model.md): the
  // newest one that can be read, or none.
  let activeDocumentId: string | null = null;
  for (const month of years.flatMap((y) => y.months.map((m) => m.documentId)).reverse()) {
    try {
      await store.readDocument(month);
      activeDocumentId = month;
      break;
    } catch {
      // In its folder but unreadable (trashed, or access lost): not verified, so not active.
    }
  }
  const manifest = {
    ...newManifest({ projectId: crypto.randomUUID(), rootFolderId, timezone: o.timezone, now: o.now() }),
    years,
    activeDocumentId,
  };
  await saveManifest(store, rootFolderId, manifest);
  return manifest;
}
