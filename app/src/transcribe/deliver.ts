import type { ApiClient } from '../api/client';
import type { LocalTranscriber } from './transcriber';
import type { CloudReason } from './types';

export type Step = { name: 'transcribing'; fraction?: number } | { name: 'uploading' };
export type Delivery = { via: 'phone' } | { via: 'cloud'; reason?: CloudReason } | { via: 'discarded' };

type Local = {
  markReceived: (id: string) => Promise<void>;
  saveTranscript: (id: string, t: { text: string; language: 'sv' | 'en' }) => Promise<void>;
  loadTranscript: (id: string) => Promise<{ text: string; language: 'sv' | 'en' } | null>;
  deleteTranscript: (id: string) => Promise<void>;
  /** Still waiting for the server: false once the owner discarded it, or the server has it. */
  isQueued: (id: string) => Promise<boolean>;
};

/** Answers from the server that will not change by asking again: an older server without the route, or text it will not take. */
const REFUSED = new Set([400, 404, 405, 413, 422]);

/**
 * Gets one submitted recording to the server by the right road (spec 007): transcribed on the phone and
 * only the text sent, or, when that cannot be done, the recording uploaded for the cloud. Whichever
 * way, the server then has the entry and the phone keeps the recording for playback until it is saved
 * or discarded. A failure to reach the server rejects, so the queue can try again; a transcript the
 * phone already made is kept for that retry and not made twice. Used by the Record screen, the
 * Journal list and the upload queue, so every road does the same.
 */
export function createDeliverer(d: {
  api: Pick<ApiClient, 'uploadAudio' | 'uploadTranscript'>;
  local: Local;
  transcriber: LocalTranscriber;
  /** The recording's path inside the app's private files, for the engine. */
  recordingPath: (id: string) => string;
  /** Remembers why the cloud was used, for the review to say (FR-L08). */
  reasons?: { set: (id: string, reason: CloudReason) => void };
}) {
  const inflight = new Map<string, Promise<Delivery>>();

  async function once(id: string, audio: Blob, onStep?: (s: Step) => void): Promise<Delivery> {
    const toCloud = async (reason?: CloudReason): Promise<Delivery> => {
      // Discarded while the phone worked on it: nothing is created on the server for it (FR-L11).
      if (!(await d.local.isQueued(id))) return { via: 'discarded' };
      onStep?.({ name: 'uploading' });
      await d.api.uploadAudio(id, audio);
      await d.local.markReceived(id);
      if (reason) d.reasons?.set(id, reason);
      return { via: 'cloud', reason };
    };

    const sendText = async (t: { text: string; language: 'sv' | 'en' }): Promise<Delivery> => {
      if (!(await d.local.isQueued(id))) {
        await d.local.deleteTranscript(id);
        return { via: 'discarded' };
      }
      onStep?.({ name: 'uploading' });
      try {
        await d.api.uploadTranscript(id, t.text, t.language);
      } catch (e) {
        const { code, status } = e as { code?: string; status?: number };
        // The server already has this entry from a recording: it is handled.
        if (code === 'CONFLICT') {
          await d.local.markReceived(id);
          return { via: 'cloud', reason: undefined };
        }
        // Refused for good: sending the same text again for ever would leave the entry stuck. The cloud takes the audio instead.
        if (status !== undefined && REFUSED.has(status)) {
          await d.local.deleteTranscript(id);
          return toCloud('server-refused');
        }
        throw e;
      }
      await d.local.markReceived(id);
      return { via: 'phone' };
    };

    const kept = await d.local.loadTranscript(id);
    if (kept) return sendText(kept);

    onStep?.({ name: 'transcribing' });
    const out = await d.transcriber.run(d.recordingPath(id), (fraction) => onStep?.({ name: 'transcribing', fraction }));
    if (out.route === 'phone') {
      if (!(await d.local.isQueued(id))) return { via: 'discarded' };
      const t = { text: out.text, language: out.language };
      await d.local.saveTranscript(id, t);
      return sendText(t);
    }
    return toCloud(out.reason);
  }

  return function deliver(id: string, audio: Blob, onStep?: (s: Step) => void): Promise<Delivery> {
    const running = inflight.get(id);
    if (running) return running;
    const run = once(id, audio, onStep).finally(() => inflight.delete(id));
    inflight.set(id, run);
    return run;
  };
}

export type Deliver = ReturnType<typeof createDeliverer>;
