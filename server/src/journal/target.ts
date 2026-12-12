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
 * Whether the manifest's document is still in its year folder. A document the owner deleted or
 * trashed in Drive reads as "no access" (drive.file), which is not a reason to reconnect Google.
 */
export async function documentStillListed(store: JournalStore, rootFolderId: string, documentId: string): Promise<boolean> {
  const manifest = await loadManifest(store, rootFolderId);
  const year = manifest.years.find((y) => y.months.some((m) => m.documentId === documentId));
  if (!year) return false;
  return (await store.listChildren(year.folderId)).some((c) => c.id === documentId);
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
  // The journal's current document moves only to a month that is newer than every month it knows: an entry
  // for a past date creates its old month without making it the current one (spec 009 FR-D06).
  const monthIndex = (y: number, m: number) => y * 12 + m;
  const newest = Math.max(-Infinity, ...manifest.years.flatMap((y) => y.months.map((m) => monthIndex(y.year, m.month))));
  const becomesCurrent = monthIndex(year, month) > newest;
  // Only a document this call created is trusted at once; one found by name is verified on its first save.
  manifest = withMonth(manifest, { year, folderId, month, documentId: doc.id, revisionId: doc.created ? revisionId : null });
  await saveManifest(store, rootFolderId, { ...manifest, activeDocumentId: becomesCurrent ? doc.id : manifest.activeDocumentId, updatedAt: new Date().toISOString() });
  return { documentId: doc.id };
}
