import type { JournalStore } from './store';
import { loadManifest, saveManifest, withMonth } from './manifest';

/** PendingItem.saveDate: the calendar date in the journal's timezone. */
export function saveDateFor(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** data-model.md § Drive naming: `YYYY-MM Month` with the English month name. */
export function monthlyDocumentTitle(saveDate: string): string {
  const month = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' }).format(new Date(`${saveDate}T12:00:00Z`));
  return `${saveDate.slice(0, 7)} ${month}`;
}

/**
 * The monthly document for a save date. Creates the year folder / document once, records
 * them in the manifest, and moves the active pointer only after the document was read back.
 */
export async function resolveTarget(store: JournalStore, rootFolderId: string, saveDate: string) {
  const year = Number(saveDate.slice(0, 4));
  const month = Number(saveDate.slice(5, 7));
  let manifest = await loadManifest(store, rootFolderId);
  const known = manifest.years.find((y) => y.year === year)?.months.find((m) => m.month === month);
  if (known) return { documentId: known.documentId };

  const folderId = manifest.years.find((y) => y.year === year)?.folderId ?? (await store.ensureFolder(rootFolderId, String(year))).id;
  const doc = await store.ensureMonthlyDocument(folderId, monthlyDocumentTitle(saveDate));
  const { revisionId } = await store.readDocument(doc.id);
  manifest = withMonth(manifest, { year, folderId, month, documentId: doc.id, revisionId });
  await saveManifest(store, rootFolderId, { ...manifest, activeDocumentId: doc.id, updatedAt: new Date().toISOString() });
  return { documentId: doc.id };
}
