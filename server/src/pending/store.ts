import type { FailureKind, PendingStage, TranscribedBy } from '@captains-log/shared';
import type { Db } from '../db';
import type { Clock } from '../clock';
import { assertTransition } from './state-machine';

const DAY = 86_400_000;

/** data-model.md PendingItem. */
export interface PendingItem {
  id: string;
  stage: PendingStage;
  createdAt: string;
  stageChangedAt: string;
  remindAt: string;
  noticeAt: string;
  deleteAt: string;
  reminderShownAt: string | null;
  noticeShownAt: string | null;
  attemptCount: number;
  nextAttemptAt: string | null;
  attemptLeaseUntil: string | null;
  lastFailure: FailureKind | null;
  approvedAt: string | null;
  saveDate: string | null;
  targetDocumentId: string | null;
  savedRevisionId: string | null;
  /** Who made the transcript: the phone, or the cloud provider (spec 007). */
  transcribedBy: TranscribedBy;
  /** What the start of the transcript said about the entry's date, as JSON, once read (spec 009); null before. */
  dateReading: string | null;
}

const COLUMNS: Record<keyof PendingItem, string> = {
  id: 'id',
  stage: 'stage',
  createdAt: 'created_at',
  stageChangedAt: 'stage_changed_at',
  remindAt: 'remind_at',
  noticeAt: 'notice_at',
  deleteAt: 'delete_at',
  reminderShownAt: 'reminder_shown_at',
  noticeShownAt: 'notice_shown_at',
  attemptCount: 'attempt_count',
  nextAttemptAt: 'next_attempt_at',
  attemptLeaseUntil: 'attempt_lease_until',
  lastFailure: 'last_failure',
  approvedAt: 'approved_at',
  saveDate: 'save_date',
  targetDocumentId: 'target_document_id',
  savedRevisionId: 'saved_revision_id',
  transcribedBy: 'transcribed_by',
  dateReading: 'date_reading',
};

const SELECT = `SELECT ${Object.entries(COLUMNS).map(([k, c]) => `${c} AS ${k}`).join(', ')} FROM pending_items`;

export type PendingPatch = Partial<Omit<PendingItem, 'id' | 'stage' | 'createdAt'>>;

export function createPendingStore(db: Db, now: Clock, opts: { graceDays: number }) {
  const get = (id: string) => (db.prepare(`${SELECT} WHERE id = ?`).get(id) as PendingItem | undefined) ?? null;
  const must = (id: string) => {
    const item = get(id);
    if (!item) throw new Error('pending item not found');
    return item;
  };

  function patch(id: string, fields: PendingPatch) {
    const keys = Object.keys(fields) as (keyof PendingPatch)[];
    if (keys.length) {
      db.prepare(`UPDATE pending_items SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`).run(
        ...keys.map((k) => fields[k] ?? null),
        id,
      );
    }
    return must(id);
  }

  return {
    get,
    patch,
    /** Idempotent: the app-generated id is the operation identity (FR-032). */
    create(id: string, transcribedBy: TranscribedBy = 'CLOUD') {
      const t = now().getTime();
      const iso = (ms: number) => new Date(ms).toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO pending_items (id, stage, created_at, stage_changed_at, remind_at, notice_at, delete_at, transcribed_by)
         VALUES (?, 'AWAITING_TRANSCRIPTION', ?, ?, ?, ?, ?, ?)`,
      ).run(id, iso(t), iso(t), iso(t + 23 * DAY), iso(t + 30 * DAY), iso(t + (30 + opts.graceDays) * DAY), transcribedBy);
      return must(id);
    },
    setStage(id: string, to: PendingStage, fields: PendingPatch = {}) {
      assertTransition(must(id).stage, to);
      db.prepare('UPDATE pending_items SET stage = ? WHERE id = ?').run(to, id);
      return patch(id, { stageChangedAt: now().toISOString(), attemptCount: 0, nextAttemptAt: null, attemptLeaseUntil: null, ...fields });
    },
    /** Items still in progress or waiting for the owner (not SAVED / DISCARDED / EXPIRED). */
    listActive: () =>
      db.prepare(`${SELECT} WHERE stage NOT IN ('SAVED', 'DISCARDED', 'EXPIRED') ORDER BY created_at`).all() as PendingItem[],
    /** Remove an item that never got its audio (its retained-blob rows go with it). */
    remove(id: string) {
      db.prepare('DELETE FROM pending_items WHERE id = ?').run(id);
    },
    /** Content-free tombstones older than `before` are deleted (research.md § retention). */
    purgeTombstones(before: Date) {
      db.prepare("DELETE FROM pending_items WHERE stage IN ('SAVED', 'DISCARDED', 'EXPIRED') AND stage_changed_at <= ?").run(before.toISOString());
    },
  };
}

export type PendingStore = ReturnType<typeof createPendingStore>;
