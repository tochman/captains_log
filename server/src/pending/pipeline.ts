import { audioMimeType } from './audio-type';
import { createLock, type JournalLock } from '../journal/lock';
import type { ItemStatus, PendingStage } from '@captains-log/shared';
import type { Clock } from '../clock';
import { HttpError, ProviderError, SaveNotConfirmed } from '../errors';
import type { Composer, Transcriber } from '../processing/ports';
import { buildCompositionRequest } from '../processing/composition';
import { readSpokenDate } from '../processing/spoken-date';
import { parseReading, refuseDate, serializeReading, toReading } from './date-reading';
import type { JournalStore } from '../journal/store';
import { loadManifest } from '../journal/manifest';
import { documentUrl } from '../journal/index-view';
import { documentStillListed, resolveTarget, saveDateFor } from '../journal/target';
import { saveEntry } from '../journal/save';
import type { BlobStore } from './blobs';
import type { PendingItem, PendingStore } from './store';
import { isTerminal } from './state-machine';
import { actionFor, classify } from './failures';
import { afterFailure, isDue, leaseFree, LEASE_MS } from './retry-policy';

const DAY = 86_400_000;
const TOMBSTONE_DAYS = 30;
const NEEDS_ACTION: Partial<Record<PendingStage, PendingStage>> = {
  AWAITING_TRANSCRIPTION: 'TRANSCRIPTION_NEEDS_ACTION',
  AWAITING_COMPOSITION: 'COMPOSITION_NEEDS_ACTION',
  AWAITING_SAVE: 'SAVE_NEEDS_ACTION',
};
const RESUME: Partial<Record<PendingStage, PendingStage>> = {
  TRANSCRIPTION_NEEDS_ACTION: 'AWAITING_TRANSCRIPTION',
  COMPOSITION_NEEDS_ACTION: 'AWAITING_COMPOSITION',
  SAVE_NEEDS_ACTION: 'AWAITING_SAVE',
};

const enc = new TextEncoder();
const dec = new TextDecoder();

const conflict = (message: string) =>
  new HttpError(409, { error: { code: 'CONFLICT', message, action: 'NONE' } });
const invalid = (message: string) => new HttpError(400, { error: { code: 'VALIDATION', message, action: 'NONE' } });
const notFound = () =>
  new HttpError(404, { error: { code: 'NOT_FOUND', message: 'This entry no longer exists.', action: 'NONE' } });

export { actionFor };

export function createPipeline(deps: {
  pending: PendingStore;
  blobs: BlobStore;
  transcriber: Transcriber;
  composer: Composer;
  journal: JournalStore;
  rootFolderId: () => Promise<string>;
  trust: Pick<import('../journal/revision-trust').RevisionTrust, 'check'>;
  /** Content-free stage timings (T102): stage, outcome code, duration and operation id only. */
  log?: (o: { event: 'stage'; stage: PendingStage; code: string; durationMs: number; operationId: string } | { event: 'warning'; code: 'TIMEZONE_DIFFERS' }) => void;
  /** Owner.timezone: used for saveDate only when the manifest cannot be read at approval. */
  timezone: string;
  now: Clock;
  /** Serialises everything that finds or creates journal folders and documents or updates the manifest. */
  journalLock?: JournalLock;
}) {
  const { pending, blobs } = deps;
  const journalLock = deps.journalLock ?? createLock();
  const running = new Map<string, Promise<void>>();

  const status = (item: PendingItem): ItemStatus => ({
    id: item.id,
    stage: item.stage,
    lastFailure: item.lastFailure,
    action: actionFor(item),
    transcribedBy: item.transcribedBy,
    // Where it went: only once Google's document has been read back with the entry in it (stage SAVED).
    ...(item.stage === 'SAVED' && item.saveDate && item.targetDocumentId ? { savedUnder: { date: item.saveDate, documentUrl: documentUrl(item.targetDocumentId) } } : {}),
  });
  const must = (id: string) => pending.get(id) ?? (() => { throw notFound(); })();

  /** The journal's time zone: the manifest's is authoritative, the configured one only seeds it and is the fallback offline. */
  const journalTimezone = () =>
    deps
      .rootFolderId()
      .then(async (root) => (await loadManifest(deps.journal, root)).timezone)
      .catch(() => deps.timezone);

  /** The item is still at the stage this step started in: not discarded or expired while a provider call was open. */
  const stillAt = (item: PendingItem) => pending.get(item.id)?.stage === item.stage;

  function fail(item: PendingItem, err: unknown) {
    if (!stillAt(item)) return; // discarded or expired meanwhile: there is nothing left to mark
    const outcome = afterFailure(item, classify(err), deps.now(), err instanceof ProviderError ? err.retryAfterMs : undefined);
    if (outcome.kind === 'schedule') pending.patch(item.id, outcome.patch);
    else pending.setStage(item.id, NEEDS_ACTION[item.stage]!, { lastFailure: outcome.lastFailure });
  }

  async function step(item: PendingItem): Promise<boolean> {
    switch (item.stage) {
      case 'AWAITING_TRANSCRIPTION': {
        const audio = blobs.get(item.id, 'AUDIO')!;
        const { text } = await deps.transcriber.transcribe({ operationId: item.id, audio, mimeType: audioMimeType(audio), languageHint: 'auto' });
        if (!stillAt(item)) return false; // discarded while the provider worked: keep nothing (FR-038)
        if (!text.trim()) {
          pending.setStage(item.id, 'TRANSCRIPTION_NEEDS_ACTION', { lastFailure: 'EMPTY_TRANSCRIPT' });
          return false;
        }
        blobs.put(item.id, 'TRANSCRIPT', enc.encode(text));
        pending.setStage(item.id, 'AWAITING_COMPOSITION', { lastFailure: null });
        blobs.prune(item.id, 'AWAITING_COMPOSITION');
        return true;
      }
      case 'AWAITING_COMPOSITION': {
        const transcript = dec.decode(blobs.get(item.id, 'TRANSCRIPT')!);
        // A date said at the start is read once, here, where both transcript paths meet (spec 009 R1). The reading is
        // kept, so a retry across midnight does not turn "yesterday" into another day. The sentence is not part of the entry.
        const today = saveDateFor(deps.now(), await journalTimezone());
        const spoken = readSpokenDate(transcript, { today });
        const reading = parseReading(item.dateReading) ?? toReading(spoken);
        if (!item.dateReading) pending.patch(item.id, { dateReading: serializeReading(reading) });
        const forComposition = spoken.kind === 'none' ? transcript : spoken.rest;
        if (spoken.kind !== 'none' && !forComposition.trim()) {
          // Only a date sentence was said: nothing to write, the same as an empty recording.
          pending.setStage(item.id, 'COMPOSITION_NEEDS_ACTION', { lastFailure: 'EMPTY_TRANSCRIPT' });
          return false;
        }
        const composed = await deps.composer.compose(buildCompositionRequest(item.id, forComposition, 'auto'));
        if (!stillAt(item)) return false;
        blobs.put(item.id, 'COMPOSED', enc.encode(JSON.stringify(composed)));
        pending.setStage(item.id, 'READY_FOR_REVIEW', { lastFailure: null });
        return false;
      }
      case 'AWAITING_SAVE': {
        // One writer at a time: another entry's save may be creating the same folder or document, or
        // updating the manifest, right now.
        const saved = await journalLock.run(async () => {
          if (!stillAt(item)) return null; // discarded while it waited its turn: never written
          const rootFolderId = await deps.rootFolderId();
          const documentId = item.targetDocumentId ?? (await resolveTarget(deps.journal, rootFolderId, item.saveDate!)).documentId;
          pending.patch(item.id, { targetDocumentId: documentId });
          const text = dec.decode(blobs.get(item.id, 'APPROVED')!);
          try {
            return await saveEntry(deps.journal, { rootFolderId, documentId, saveDate: item.saveDate!, text, operationId: item.id, trust: deps.trust, now: deps.now });
          } catch (err) {
            // A document gone from its folder is the owner's to look at, not a reason to reconnect Google.
            const gone = err instanceof ProviderError && err.kind === 'PERMISSION_DENIED' && !(await documentStillListed(deps.journal, rootFolderId, documentId).catch(() => true));
            throw gone ? new ProviderError('STRUCTURE_AMBIGUOUS') : err;
          }
        });
        // Discarded during the write itself: Google may already hold the entry, but the item stays discarded.
        if (!saved || !stillAt(item)) return false;
        pending.setStage(item.id, 'SAVED', { savedRevisionId: saved.revisionId, lastFailure: null });
        blobs.prune(item.id, 'SAVED');
        return false;
      }
      default:
        return false;
    }
  }

  async function run(id: string) {
    for (;;) {
      let item = pending.get(id)!;
      if (!NEEDS_ACTION[item.stage]) return;
      // A lease still held by an earlier (possibly crashed) attempt means it may be in progress.
      if (!leaseFree(item, deps.now())) return;
      item = pending.patch(id, { attemptLeaseUntil: new Date(deps.now().getTime() + LEASE_MS).toISOString(), nextAttemptAt: null });
      const started = performance.now();
      const timing = (code: string) =>
        deps.log?.({ event: 'stage', stage: item.stage, code, durationMs: Math.round(performance.now() - started), operationId: id });
      try {
        const more = await step(item);
        timing('OK');
        if (!more) return;
      } catch (err) {
        timing(err instanceof SaveNotConfirmed ? `SAVE_NOT_CONFIRMED_${err.reason}` : classify(err));
        fail(item, err);
        return;
      }
    }
  }

  /** One run per item at a time: never overlap attempts for the same operation (FR-035). */
  function kick(id: string) {
    if (running.has(id)) return;
    // Nothing may escape as an unhandled rejection: that would stop the server process.
    const p = run(id)
      .catch(() => {
        const stage = pending.get(id)?.stage;
        if (stage) deps.log?.({ event: 'stage', stage, code: 'UNEXPECTED', durationMs: 0, operationId: id });
      })
      .finally(() => running.delete(id));
    running.set(id, p);
  }

  const approvals = new Map<string, Promise<ItemStatus>>();

  async function approveOnce(id: string, text: string, journalDate?: string): Promise<ItemStatus> {
    const item = must(id);
    if (item.stage !== 'READY_FOR_REVIEW') {
      if (item.approvedAt) return status(item);
      throw conflict('This entry is not ready to be approved.');
    }
    // saveDate is fixed now, in Manifest.timezone; Owner.timezone seeded it, so it is the fallback offline.
    const timezone = await journalTimezone();
    // The manifest is authoritative; the configured zone only seeds it (data-model.md Owner.timezone). Codes only, no values.
    if (timezone !== deps.timezone) deps.log?.({ event: 'warning', code: 'TIMEZONE_DIFFERS' });
    // Discarded while the manifest was being read: nothing is approved and nothing is kept.
    if (pending.get(id)?.stage !== 'READY_FOR_REVIEW') throw conflict('This entry is not ready to be approved.');
    const now = deps.now();
    const today = saveDateFor(now, timezone);
    // The journal date: the owner's choice, else the date heard in the recording, else today's; a question still open
    // has no date to fall back on (spec 009 FR-D04). It is judged in the journal's time zone and fixed here with the text.
    const reading = parseReading(item.dateReading);
    const date = journalDate ?? (reading?.kind === 'DATE' ? reading.date : today);
    if (journalDate === undefined && reading?.kind === 'QUESTION') throw conflict('Choose a date for this entry first.');
    const refused = refuseDate(date, today);
    if (refused) throw invalid(refused);
    blobs.put(id, 'APPROVED', enc.encode(text));
    const next = pending.setStage(id, 'AWAITING_SAVE', { approvedAt: now.toISOString(), saveDate: date });
    blobs.prune(id, 'AWAITING_SAVE');
    kick(id);
    return status(next);
  }

  return {
    journalLock,
    status: (id: string) => status(must(id)),

    receiveAudio(id: string, audio: Uint8Array) {
      const existing = pending.get(id);
      if (existing && isTerminal(existing.stage)) throw conflict('This recording was already handled.');
      if (existing) {
        // A retry after an attempt that left the entry without its audio: supply it now.
        if (existing.stage === 'AWAITING_TRANSCRIPTION' && !blobs.kinds(id).includes('AUDIO')) {
          blobs.put(id, 'AUDIO', audio);
          kick(id);
        }
        return status(existing);
      }
      const item = pending.create(id);
      try {
        blobs.put(id, 'AUDIO', audio);
      } catch (err) {
        pending.remove(id); // no entry waiting for audio that never arrived: the app's retry starts clean
        throw err;
      }
      kick(id);
      return status(item);
    },

    /**
     * The phone made the text itself (spec 007): the entry starts at "waiting for composition" and
     * no audio is ever needed. The same id again is the same entry; an entry that began from a
     * recording is not overwritten.
     */
    receiveTranscript(id: string, text: string) {
      const existing = pending.get(id);
      if (existing) {
        if (isTerminal(existing.stage)) throw conflict('This entry was already handled.');
        if (existing.transcribedBy !== 'PHONE') throw conflict('This entry already started from a recording.');
        return status(existing);
      }
      pending.create(id, 'PHONE');
      try {
        blobs.put(id, 'TRANSCRIPT', enc.encode(text));
        pending.setStage(id, 'AWAITING_COMPOSITION', { lastFailure: null });
      } catch (err) {
        pending.remove(id); // no entry waiting for a transcript that never arrived: the app's retry starts clean
        throw err;
      }
      kick(id);
      return status(must(id));
    },

    async review(id: string) {
      const item = must(id);
      if (item.stage !== 'READY_FOR_REVIEW') throw conflict('This entry is not ready for review.');
      const composed = JSON.parse(dec.decode(blobs.get(id, 'COMPOSED')!));
      const today = saveDateFor(deps.now(), await journalTimezone());
      const reading = parseReading(item.dateReading);
      const journalDate =
        reading?.kind === 'DATE'
          ? { today, date: reading.date, source: 'HEARD' as const }
          : reading?.kind === 'QUESTION'
            ? { today, date: null, source: 'QUESTION' as const, question: reading.question, candidates: reading.candidates }
            : { today, date: today, source: 'TODAY' as const };
      return { id, transcript: dec.decode(blobs.get(id, 'TRANSCRIPT')!), composed: composed.text, uncertainSpans: composed.uncertainSpans, transcribedBy: item.transcribedBy, journalDate };
    },

    /**
     * Explicit owner approval is the only way into AWAITING_SAVE (FR-018). Repeats are no-ops, also
     * when they arrive while the first is still running: they share its result, and the approved
     * text is the first one received.
     */
    approve(id: string, text: string, journalDate?: string): Promise<ItemStatus> {
      const open = approvals.get(id);
      if (open) return open;
      const run = approveOnce(id, text, journalDate).finally(() => approvals.delete(id));
      approvals.set(id, run);
      return run;
    },

    discard(id: string) {
      const item = must(id);
      if (!isTerminal(item.stage)) pending.setStage(id, 'DISCARDED');
      blobs.prune(id, 'DISCARDED');
    },

    /** Owner retry: from *_NEEDS_ACTION, or "retry now" for a scheduled transient retry. */
    retry(id: string) {
      const item = must(id);
      const resume = RESUME[item.stage];
      if (resume && item.lastFailure !== 'EMPTY_TRANSCRIPT') {
        pending.setStage(id, resume, { lastFailure: null });
      } else if (NEEDS_ACTION[item.stage] && item.nextAttemptAt) {
        pending.patch(id, { nextAttemptAt: null });
      } else {
        throw conflict('This entry cannot be retried right now.');
      }
      kick(id);
      return status(must(id));
    },

    /** GET /items: stage and timing only, never content (FR-039). Marks reminders as shown. */
    list() {
      const now = deps.now();
      return pending.listActive().map((item) => {
        let remindDue: 'REMINDER' | 'DELETE_NOTICE' | null = null;
        if (now >= new Date(item.noticeAt)) {
          remindDue = 'DELETE_NOTICE';
          if (!item.noticeShownAt) pending.patch(item.id, { noticeShownAt: now.toISOString() });
        } else if (now >= new Date(item.remindAt)) {
          remindDue = 'REMINDER';
          if (!item.reminderShownAt) pending.patch(item.id, { reminderShownAt: now.toISOString() });
        }
        const { id, stage, createdAt, lastFailure, remindAt, noticeAt, deleteAt } = item;
        return { id, stage, createdAt, lastFailure, action: actionFor(item), remindDue, remindAt, noticeAt, deleteAt };
      });
    },

    discardPreview: (id: string) => ({ deletes: blobs.kinds(must(id).id) }),

    /**
     * Called every 60 s (scheduler.ts) and at start-up: resume due work (including items left by a
     * restart), expire items past deleteAt (FR-034) and purge old tombstones.
     */
    async tick() {
      const now = deps.now();
      blobs.sweep(); // before the tombstones go: leftovers of a crash are removed while their item is still known
      for (const item of pending.listActive()) {
        if (running.has(item.id)) continue;
        if (now >= new Date(item.deleteAt)) {
          pending.setStage(item.id, 'EXPIRED');
          blobs.prune(item.id, 'EXPIRED');
        } else if (NEEDS_ACTION[item.stage] && isDue(item, now)) {
          kick(item.id);
        }
      }
      pending.purgeTombstones(new Date(now.getTime() - TOMBSTONE_DAYS * DAY));
    },

    /** Test/shutdown helper: wait until no item is being processed. */
    async drain() {
      while (running.size) await Promise.all(running.values());
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
