import type { Action, ItemStatus } from '@captains-log/shared';
import type { Clock } from '../clock';
import { ProviderError, HttpError } from '../errors';
import type { Composer, Transcriber } from '../processing/ports';
import { buildCompositionRequest } from '../processing/composition';
import type { JournalStore } from '../journal/store';
import { loadManifest } from '../journal/manifest';
import { resolveTarget, saveDateFor } from '../journal/target';
import { saveEntry } from '../journal/save';
import type { BlobStore } from './blobs';
import type { PendingItem, PendingStore } from './store';
import { isTerminal } from './state-machine';

const enc = new TextEncoder();
const dec = new TextDecoder();

const conflict = (message: string) =>
  new HttpError(409, { error: { code: 'CONFLICT', message, action: 'NONE' } });
const notFound = () =>
  new HttpError(404, { error: { code: 'NOT_FOUND', message: 'This entry no longer exists.', action: 'NONE' } });

export function actionFor(item: PendingItem): Action {
  if (item.lastFailure === 'EMPTY_TRANSCRIPT') return 'DISCARD';
  if (item.lastFailure === 'AUTH_REVOKED' || item.lastFailure === 'PERMISSION_DENIED') return 'RECONNECT_GOOGLE';
  if (item.stage.endsWith('_NEEDS_ACTION')) return 'RETRY';
  return 'NONE';
}

export function createPipeline(deps: {
  pending: PendingStore;
  blobs: BlobStore;
  transcriber: Transcriber;
  composer: Composer;
  journal: JournalStore;
  rootFolderId: () => Promise<string>;
  /** Owner.timezone: used for saveDate only when the manifest cannot be read at approval. */
  timezone: string;
  now: Clock;
}) {
  const { pending, blobs } = deps;
  const running = new Map<string, Promise<void>>();

  const status = (item: PendingItem): ItemStatus => ({ id: item.id, stage: item.stage, lastFailure: item.lastFailure, action: actionFor(item) });
  const must = (id: string) => pending.get(id) ?? (() => { throw notFound(); })();

  function fail(item: PendingItem, err: unknown) {
    const kind = err instanceof ProviderError ? err.kind : 'UNKNOWN';
    const to = item.stage === 'AWAITING_TRANSCRIPTION' ? 'TRANSCRIPTION_NEEDS_ACTION' : item.stage === 'AWAITING_COMPOSITION' ? 'COMPOSITION_NEEDS_ACTION' : 'SAVE_NEEDS_ACTION';
    pending.setStage(item.id, to, { lastFailure: kind });
  }

  async function step(item: PendingItem): Promise<boolean> {
    switch (item.stage) {
      case 'AWAITING_TRANSCRIPTION': {
        const { text } = await deps.transcriber.transcribe({ operationId: item.id, audio: blobs.get(item.id, 'AUDIO')!, mimeType: 'audio/webm', languageHint: 'auto' });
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
        const composed = await deps.composer.compose(buildCompositionRequest(item.id, transcript, 'auto'));
        blobs.put(item.id, 'COMPOSED', enc.encode(JSON.stringify(composed)));
        pending.setStage(item.id, 'READY_FOR_REVIEW', { lastFailure: null });
        return false;
      }
      case 'AWAITING_SAVE': {
        const rootFolderId = await deps.rootFolderId();
        const documentId = item.targetDocumentId ?? (await resolveTarget(deps.journal, rootFolderId, item.saveDate!)).documentId;
        pending.patch(item.id, { targetDocumentId: documentId });
        const text = dec.decode(blobs.get(item.id, 'APPROVED')!);
        const { revisionId } = await saveEntry(deps.journal, { rootFolderId, documentId, saveDate: item.saveDate!, text, operationId: item.id });
        pending.setStage(item.id, 'SAVED', { savedRevisionId: revisionId, lastFailure: null });
        blobs.prune(item.id, 'SAVED');
        return false;
      }
      default:
        return false;
    }
  }

  async function run(id: string) {
    for (;;) {
      const item = pending.get(id)!;
      try {
        if (!(await step(item))) return;
      } catch (err) {
        fail(item, err);
        return;
      }
    }
  }

  /** One run per item at a time: never overlap attempts for the same operation (FR-035). */
  function kick(id: string) {
    if (running.has(id)) return;
    const p = run(id).finally(() => running.delete(id));
    running.set(id, p);
  }

  return {
    status: (id: string) => status(must(id)),

    receiveAudio(id: string, audio: Uint8Array) {
      const existing = pending.get(id);
      if (existing) return status(existing);
      const item = pending.create(id);
      blobs.put(id, 'AUDIO', audio);
      kick(id);
      return status(item);
    },

    review(id: string) {
      const item = must(id);
      if (item.stage !== 'READY_FOR_REVIEW') throw conflict('This entry is not ready for review.');
      const composed = JSON.parse(dec.decode(blobs.get(id, 'COMPOSED')!));
      return { id, transcript: dec.decode(blobs.get(id, 'TRANSCRIPT')!), composed: composed.text, uncertainSpans: composed.uncertainSpans };
    },

    /** Explicit owner approval is the only way into AWAITING_SAVE (FR-018). Repeats are no-ops. */
    async approve(id: string, text: string) {
      const item = must(id);
      if (item.stage !== 'READY_FOR_REVIEW') {
        if (item.approvedAt) return status(item);
        throw conflict('This entry is not ready to be approved.');
      }
      // saveDate is fixed now, in Manifest.timezone; Owner.timezone seeded it, so it is the fallback offline.
      const timezone = await deps
        .rootFolderId()
        .then(async (root) => (await loadManifest(deps.journal, root)).timezone)
        .catch(() => deps.timezone);
      const now = deps.now();
      blobs.put(id, 'APPROVED', enc.encode(text));
      const next = pending.setStage(id, 'AWAITING_SAVE', { approvedAt: now.toISOString(), saveDate: saveDateFor(now, timezone) });
      blobs.prune(id, 'AWAITING_SAVE');
      kick(id);
      return status(next);
    },

    discard(id: string) {
      const item = must(id);
      if (!isTerminal(item.stage)) pending.setStage(id, 'DISCARDED');
      blobs.prune(id, 'DISCARDED');
    },

    /** Test/shutdown helper: wait until no item is being processed. */
    async drain() {
      while (running.size) await Promise.all(running.values());
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
