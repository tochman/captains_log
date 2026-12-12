import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { JournalStore } from './store';

const isIanaZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

// Mirrors contracts/manifest.schema.json. Strict objects: no content can be smuggled in (FR-030).
// `dateLocales` records how this journal's dates are read (FR-029). Reading currently recognises all
// three, so the list is validated and kept but does not yet change what is recognised.
export const Manifest = z.strictObject({
  schemaVersion: z.literal(1),
  projectId: z.uuid(),
  rootFolderId: z.string().min(1),
  timezone: z.string().min(1).refine(isIanaZone, 'must be an IANA zone'),
  dateLocales: z
    .array(z.enum(['sv-SE', 'en-GB', 'en-US']))
    .min(1)
    .refine((l) => new Set(l).size === l.length, 'locales must be unique'),
  conventions: z.strictObject({
    introductionBoundary: z.literal('first-date-marker'),
    newMarkerForm: z.literal('smart-chip'),
    markerChip: z.strictObject({ dateFormat: z.string(), locale: z.string() }),
    entryOrder: z.literal('newest-first'),
  }),
  years: z.array(
    z.strictObject({
      year: z.number().int().min(2000).max(2200),
      folderId: z.string().min(1),
      months: z.array(
        z.strictObject({
          month: z.number().int().min(1).max(12),
          documentId: z.string().min(1),
          lastTrustedRevisionId: z.string().nullable(),
        }),
      ),
    }),
  ),
  activeDocumentId: z.string().nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
}).superRefine((m, ctx) => {
  // data-model.md: documentId is unique across the manifest, years and months appear once, and the
  // active pointer names a document that is listed.
  const ids = new Set<string>();
  const years = new Set<number>();
  for (const [yi, y] of m.years.entries()) {
    if (years.has(y.year)) ctx.addIssue({ code: 'custom', path: ['years', yi, 'year'], message: 'year listed twice' });
    years.add(y.year);
    const months = new Set<number>();
    for (const [mi, x] of y.months.entries()) {
      if (months.has(x.month)) ctx.addIssue({ code: 'custom', path: ['years', yi, 'months', mi, 'month'], message: 'month listed twice' });
      months.add(x.month);
      if (ids.has(x.documentId)) ctx.addIssue({ code: 'custom', path: ['years', yi, 'months', mi, 'documentId'], message: 'documentId must be unique' });
      ids.add(x.documentId);
    }
  }
  if (m.activeDocumentId !== null && !ids.has(m.activeDocumentId)) {
    ctx.addIssue({ code: 'custom', path: ['activeDocumentId'], message: 'must be a listed document' });
  }
});
export type Manifest = z.infer<typeof Manifest>;

export function newManifest(o: { projectId: string; rootFolderId: string; timezone: string; now: Date }): Manifest {
  return {
    schemaVersion: 1,
    projectId: o.projectId,
    rootFolderId: o.rootFolderId,
    timezone: o.timezone,
    dateLocales: ['sv-SE', 'en-GB', 'en-US'],
    conventions: {
      introductionBoundary: 'first-date-marker',
      newMarkerForm: 'smart-chip',
      markerChip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' },
      entryOrder: 'newest-first',
    },
    years: [],
    activeDocumentId: null,
    updatedAt: o.now.toISOString(),
  };
}

/** Add a month (Manifest.years[].months[].documentId must stay unique). */
export function withMonth(
  m: Manifest,
  e: { year: number; folderId: string; month: number; documentId: string; revisionId: string | null },
): Manifest {
  if (m.years.some((y) => y.months.some((x) => x.documentId === e.documentId))) {
    throw new Error('documentId must be unique in the manifest');
  }
  const years = m.years.some((y) => y.year === e.year) ? m.years : [...m.years, { year: e.year, folderId: e.folderId, months: [] }];
  return {
    ...m,
    years: years
      .map((y) =>
        y.year !== e.year
          ? y
          : { ...y, months: [...y.months, { month: e.month, documentId: e.documentId, lastTrustedRevisionId: e.revisionId }].sort((a, b) => a.month - b.month) },
      )
      .sort((a, b) => a.year - b.year),
  };
}

/** Remove one month (its year folder stays). The active pointer is cleared if it pointed at that month. */
export function withoutMonth(m: Manifest, year: number, month: number): Manifest {
  const gone = m.years.find((y) => y.year === year)?.months.find((x) => x.month === month);
  if (!gone) return m;
  return {
    ...m,
    years: m.years.map((y) => (y.year === year ? { ...y, months: y.months.filter((x) => x.month !== month) } : y)),
    activeDocumentId: m.activeDocumentId === gone.documentId ? null : m.activeDocumentId,
  };
}

export function withTrustedRevision(m: Manifest, documentId: string, revisionId: string): Manifest {
  return {
    ...m,
    years: m.years.map((y) => ({
      ...y,
      months: y.months.map((x) => (x.documentId === documentId ? { ...x, lastTrustedRevisionId: revisionId } : x)),
    })),
  };
}

export async function loadManifest(store: JournalStore, rootFolderId: string): Promise<Manifest> {
  const parsed = Manifest.safeParse(await store.readManifest(rootFolderId));
  if (!parsed.success) throw new Error('manifest missing or invalid');
  return parsed.data;
}

/** Validate → write whole file → read back and compare (data-model.md § Manifest update rule). */
export async function saveManifest(store: JournalStore, rootFolderId: string, m: Manifest) {
  const valid = Manifest.parse(m);
  await store.writeManifest(rootFolderId, valid);
  if (!isDeepStrictEqual(await store.readManifest(rootFolderId), valid)) throw new Error('could not verify manifest write');
}
