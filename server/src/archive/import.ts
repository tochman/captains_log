import { ProviderError } from '../errors';
import { loadManifest, saveManifest, withMonth, withoutMonth } from '../journal/manifest';
import type { JournalStore } from '../journal/store';
import { parseStructure } from '../journal/structure';
import type { createMonthWriter } from './docs-api';
import type { MonthPlan, Plan } from './plan';
import { buildMonthRequests } from './requests';

type Writer = ReturnType<typeof createMonthWriter>;
export interface ImportDeps {
  store: JournalStore;
  writer: Pick<Writer, 'batchUpdate' | 'trash'>;
  rootFolderId: string;
  now: () => Date;
  /** Progress, in words and numbers only: never an entry (FR-A03). */
  log?: (line: string) => void;
}
export type MonthStatus = 'created' | 'completed' | 'adopted' | 'skipped' | 'failed' | 'not-attempted';
export interface MonthResult {
  title: string;
  status: MonthStatus;
  reason?: string;
}
export interface ImportResult {
  months: MonthResult[];
  /** Why the run stopped early, if it did. */
  aborted: string | null;
}

const keyOf = (m: MonthPlan) => `${m.year}-${String(m.month).padStart(2, '0')}`;

/**
 * Compare a month document with its plan: the same days in the same order, and the same number of
 * written paragraphs under each. Returns what differs, in words, or null (FR-A10).
 */
async function mismatch(store: JournalStore, documentId: string, month: MonthPlan): Promise<string | null> {
  const s = parseStructure((await store.readDocument(documentId)).body);
  const got = s.markers.map((m) => m.date);
  const want = month.days.map((d) => d.date);
  if (got.length !== want.length || got.some((d, i) => d !== want[i])) return `the days differ (${got.length} found, ${want.length} planned)`;
  for (const [i, marker] of s.markers.entries()) {
    const end = s.markers[i + 1]?.position ?? s.paragraphs.length;
    const written = s.paragraphs.slice(marker.position + 1, end).filter((p) => p.block.kind === 'text').length;
    const planned = month.days[i]!.paragraphs.filter((p) => p.runs.some((r) => r.text.trim() !== '') || p.bullet).length;
    if (written !== planned) return `day ${want[i]} has ${written} written paragraphs, ${planned} planned`;
  }
  return null;
}

/** `wroteIt`: this run wrote the document, so the revision it left is trusted; a document only found by name is verified by the app before its first save (spec 001 FR-040). */
async function record(d: ImportDeps, month: MonthPlan, folderId: string, documentId: string, wroteIt: boolean) {
  const manifest = await loadManifest(d.store, d.rootFolderId); // fresh: the app may have written to it meanwhile
  if (manifest.years.some((y) => y.months.some((m) => m.documentId === documentId))) return;
  const revisionId = wroteIt ? (await d.store.readDocument(documentId)).revisionId : null;
  await saveManifest(d.store, d.rootFolderId, {
    ...withMonth(manifest, { year: month.year, folderId, month: month.month, documentId, revisionId }),
    updatedAt: d.now().toISOString(),
  });
}

async function populate(d: ImportDeps, month: MonthPlan, documentId: string, chip: { dateFormat: string; locale: string }): Promise<string | null> {
  try {
    let revision = (await d.store.readDocument(documentId)).revisionId;
    for (const batch of buildMonthRequests(month, chip)) revision = (await d.writer.batchUpdate(documentId, batch, revision)).revisionId;
  } catch (e) {
    await d.writer.trash(documentId).catch(() => {});
    return `writing failed (${(e as { kind?: string }).kind ?? 'unknown'})`;
  }
  const wrong = await mismatch(d.store, documentId, month);
  if (wrong) {
    await d.writer.trash(documentId).catch(() => {});
    return `the written month does not match the plan: ${wrong}`;
  }
  return null;
}

async function importMonth(d: ImportDeps, month: MonthPlan): Promise<MonthResult> {
  const manifest = await loadManifest(d.store, d.rootFolderId);
  const { title } = month;
  if (manifest.years.find((y) => y.year === month.year)?.months.some((m) => m.month === month.month)) return { title, status: 'skipped' };

  const folderId =
    manifest.years.find((y) => y.year === month.year)?.folderId ??
    (await d.store.listChildren(d.rootFolderId)).find((c) => c.kind === 'folder' && c.name === String(month.year))?.id ??
    (await d.store.ensureFolder(d.rootFolderId, String(month.year))).id;
  const existing = (await d.store.listChildren(folderId)).find((c) => c.kind === 'document' && c.name === title);
  const chip = manifest.conventions.markerChip;
  const sizes = `${month.dayCount} days, ${month.writtenParagraphs} paragraphs`;

  if (existing) {
    if ((await mismatch(d.store, existing.id, month)) === null) {
      await record(d, month, folderId, existing.id, false);
      d.log?.(`${title}: already there and matches the plan, recorded (${sizes})`);
      return { title, status: 'adopted' };
    }
    if (parseStructure((await d.store.readDocument(existing.id)).body).paragraphs.length > 0) {
      return { title, status: 'failed', reason: 'a document with this name already holds something else; look at it in Drive' };
    }
    const failed = await populate(d, month, existing.id, chip);
    if (failed) return { title, status: 'failed', reason: failed };
    await record(d, month, folderId, existing.id, true);
    d.log?.(`${title}: completed (${sizes})`);
    return { title, status: 'completed' };
  }

  const created = await d.store.ensureMonthlyDocument(folderId, title);
  const failed = await populate(d, month, created.id, chip);
  if (failed) return { title, status: 'failed', reason: failed };
  await record(d, month, folderId, created.id, true);
  d.log?.(`${title}: created (${sizes})`);
  return { title, status: 'created' };
}

/**
 * Create the monthly documents (spec 004 FR-A04, FR-A09, FR-A10, FR-A12), oldest month first.
 * Months the manifest already has are left alone; a month that cannot be finished is trashed and
 * stops the run, so nothing half-made is ever recorded.
 */
export async function importMonths(d: ImportDeps, plan: Plan, opts: { only?: string[] }): Promise<ImportResult> {
  const months: MonthResult[] = [];
  let aborted: string | null = null;
  for (const month of plan.months.filter((m) => !opts.only || opts.only.includes(keyOf(m)))) {
    if (aborted) {
      months.push({ title: month.title, status: 'not-attempted' });
      continue;
    }
    const result = await importMonth(d, month);
    months.push(result);
    if (result.status === 'failed') {
      aborted = `${month.title}: ${result.reason}`;
      d.log?.(`stopped at ${aborted}`);
    }
  }
  return { months, aborted };
}

/** Remove a month the import made, so a try-out can be undone. Refuses if the document changed since (unless forced). */
export async function undoMonth(d: ImportDeps, key: string, o: { force?: boolean }): Promise<{ ok: true } | { ok: false; reason: string }> {
  const [year, month] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))];
  const manifest = await loadManifest(d.store, d.rootFolderId);
  const entry = manifest.years.find((y) => y.year === year)?.months.find((m) => m.month === month);
  if (!entry) return { ok: false, reason: `${key} is not in the manifest` };
  // Gone (deleted, trashed, no longer ours) is a month to take out of the manifest; anything else that stops the read
  // (a network or Google failure) is not an answer, and nothing is changed.
  let read: Awaited<ReturnType<typeof d.store.readDocument>> | null;
  try {
    read = await d.store.readDocument(entry.documentId);
  } catch (e) {
    if (!(e instanceof ProviderError && e.kind === 'PERMISSION_DENIED')) return { ok: false, reason: `${key} could not be read just now; nothing was changed, try again` };
    read = null;
  }
  if (read !== null && !o.force) {
    // The trusted revision moves on with every save the app makes, so it cannot tell the import's month from one the
    // app has written to since: an entry the app saved leaves its own named range behind.
    if (read.namedRanges.some((n) => n.startsWith('cl-op-'))) return { ok: false, reason: `${key} has entries saved by the app since it was imported; use --force to remove it anyway` };
    if (entry.lastTrustedRevisionId === null) return { ok: false, reason: `${key} was already in Drive when the import ran, so it is not known to be the import's; use --force to remove it anyway` };
    if (read.revisionId !== entry.lastTrustedRevisionId) return { ok: false, reason: `${key} has changed since it was imported; use --force to remove it anyway` };
  }
  if (read !== null) await d.writer.trash(entry.documentId);
  await saveManifest(d.store, d.rootFolderId, { ...withoutMonth(manifest, year, month), updatedAt: d.now().toISOString() });
  d.log?.(`${key}: removed`);
  return { ok: true };
}
