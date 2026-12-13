import type { JournalIndex } from '@captains-log/shared';
import type { Manifest } from './manifest';

export const documentUrl = (documentId: string) => `https://docs.google.com/document/d/${encodeURIComponent(documentId)}/edit`;

/**
 * The journal by year and month, built from the manifest alone plus what is listed in each year
 * folder (specs/005-journal-index FR-J01…J09). Only year, month, two flags and a link leave here:
 * no entry text, no names, no ids apart from the one inside the link.
 *
 * @param listed document ids found in each year folder, by folder id; a month whose document is
 *   not in its folder's set is unavailable (deleted, trashed or moved).
 * @param today the date in the journal's time zone, `YYYY-MM-DD`, which decides the current month.
 */
export function buildJournalIndex(manifest: Manifest, listed: Record<string, ReadonlySet<string>>, today: string): JournalIndex {
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  return {
    years: manifest.years
      .filter((y) => y.months.length > 0)
      .map((y) => ({
        year: y.year,
        months: y.months
          .map((m) => {
            const available = listed[y.folderId]?.has(m.documentId) ?? false;
            return {
              month: m.month,
              available,
              current: y.year === thisYear && m.month === thisMonth,
              ...(available ? { url: documentUrl(m.documentId) } : {}),
            };
          })
          .sort((a, b) => b.month - a.month),
      }))
      .sort((a, b) => b.year - a.year),
  };
}
