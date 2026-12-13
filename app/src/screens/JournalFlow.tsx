import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { FAILURE_MESSAGES, type ItemStatus, type PendingStage, type ReviewPayload } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import type { Recorder, Recording, RecorderFailure } from '../capture/recorder';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Playback } from '../ui/Playback';
import { ScreenTitle } from '../ui/ScreenTitle';
import { StatusBadge, type StatusState } from '../ui/StatusBadge';
import { ReviewDate, longDate } from './ReviewDate';
import type { Delivery, Step } from '../transcribe/deliver';
import type { CloudReason } from '../transcribe/types';

type Api = Pick<ApiClient, 'uploadAudio' | 'getItem' | 'getReview' | 'approve' | 'discard'>;
export type Local = {
  /** Queue for upload (the owner submitted it). */
  saveLocal: (id: string, a: Blob) => Promise<void>;
  /** Keep a recording that was just stopped, before the owner chooses to submit or discard it. */
  holdLocal: (id: string, a: Blob) => Promise<void>;
  /** The server has it: keep the phone copy for playback until saved or discarded. */
  markReceived: (id: string) => Promise<void>;
  loadLocal: (id: string) => Promise<Blob | null>;
  deleteLocal: (id: string) => Promise<void>;
};

type Phase =
  | { name: 'idle'; saved?: boolean; /** Where the server says it went: the day, and the month's document. */ savedUnder?: { date: string; documentUrl: string } }
  | { name: 'recording' }
  | { name: 'stopped'; rec: Recording; note?: string }
  | { name: 'transcribing'; id: string; fraction?: number }
  | { name: 'uploading'; id: string }
  | { name: 'processing'; id: string; via?: 'phone' }
  | { name: 'silent'; id: string }
  | { name: 'offline'; id: string; saving: boolean }
  | { name: 'review'; review: ReviewPayload }
  | { name: 'saving'; id: string };

const MIC_MESSAGES: Record<RecorderFailure, string> = {
  denied:
    "Captain's Log needs microphone access to record. Allow it in Settings › Apps › Captain's Log › Permissions, then try again.",
  unavailable: 'No microphone is available. Check that no other app is using it, then try again.',
  failed: 'Recording could not start. Please try again.',
};
const NEEDS_ACTION =
  'This entry could not be finished right now. It is kept safely and you can retry it from Journal.';

const STATUS: Record<Phase['name'], [StatusState, string]> = {
  idle: ['idle', 'Ready to record'],
  recording: ['recording', 'Recording'],
  stopped: ['idle', 'Recording stopped'],
  transcribing: ['processing', 'Transcribing on this device'],
  uploading: ['processing', 'Sending to the server'],
  processing: ['processing', 'Transcribing and composing'],
  silent: ['attention', 'Nothing was heard'],
  offline: ['attention', 'Waiting for the connection'],
  review: ['review', 'Ready for review'],
  saving: ['saving', 'Saving'],
};

/**
 * Why the cloud transcribed an entry the owner expected the phone to do. Only for failures; the owner's
 * own choices and missing models are just the label (spec 007 FR-L08). Never any journal text.
 */
const CLOUD_NOTICE: Partial<Record<CloudReason, string>> = {
  'engine-failed': 'The speech engine on this device stopped, so the cloud transcribed it.',
  'model-damaged': 'A speech model on this device could not be used, so the cloud transcribed it. You can download it again in Settings.',
  'low-memory': 'The device ran low on memory, so the cloud transcribed it.',
  language: 'The recording was in a language this device does not handle, so the cloud transcribed it.',
  'server-refused': 'The server could not take the text from this device, so the cloud transcribed it.',
};

/** What the Record screen did before the phone could transcribe: upload the recording and wait. */
const cloudOnly = (api: Pick<ApiClient, 'uploadAudio'>, local: Pick<Local, 'markReceived'>) => async (id: string, audio: Blob): Promise<Delivery> => {
  await api.uploadAudio(id, audio);
  await local.markReceived(id); // the server has it; kept on the phone for playback
  return { via: 'cloud' };
};

const errorText = (e: unknown) =>
  e instanceof Error && e.name === 'ApiError'
    ? e.message
    : 'Something went wrong. Please try again.';

/** Uncertain passages from the composed text, shown highlighted for the owner to check (FR-017). */
function Uncertain({ review }: { review: ReviewPayload }) {
  if (!review.uncertainSpans.length) return null;
  return (
    <p className="cl-uncertain">
      Check these passages:{' '}
      {review.uncertainSpans.map((s) => (
        <mark key={s.start}>{review.composed.slice(s.start, s.end)}</mark>
      ))}
    </p>
  );
}

/** Record → processing → review → save (US1). */
export function JournalFlow({
  api,
  recorder,
  local,
  pollMs = 1500,
  resumeId,
  deliver,
  cloudReasons,
  openAppSettings,
  openLink,
  onItemsChanged,
  onLocalChanged,
}: {
  api: Api;
  recorder: Recorder;
  local: Local;
  pollMs?: number;
  /** Continue an existing item (from Pending) instead of recording. */
  resumeId?: string;
  /** Gets a submitted recording to the server: transcribed on the phone, or uploaded for the cloud (spec 007). Without it, the recording is uploaded. */
  deliver?: (id: string, audio: Blob, onStep?: (s: Step) => void) => Promise<Delivery>;
  /** Why the cloud transcribed an entry, remembered across screens (spec 007 FR-L08). */
  cloudReasons?: { get: (id: string) => CloudReason | undefined; clear: (id: string) => void };
  /** Opens this app's page in the system settings (Android); not offered where it is not given. */
  openAppSettings?: () => Promise<void>;
  /** Opens a link outside the app (the month's Google Doc after a save); the button is not offered where it is not given. */
  openLink?: (url: string) => void | Promise<unknown>;
  /** An entry stopped being pending (saved or discarded): the device reminders for it must go (FR-034). */
  onItemsChanged?: () => void;
  /** Recordings on the phone changed (held, queued, received, deleted): counts and lists need a refresh. */
  onLocalChanged?: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(
    resumeId ? { name: 'processing', id: resumeId } : { name: 'idle' },
  );
  const [error, setError] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [cloudReason, setCloudReason] = useState<CloudReason | undefined>(undefined);
  /** The date the owner picked on the review (spec 009); null until they do. */
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const elapsed = useElapsed(phase.name === 'recording');
  const levels = useLevels(phase.name === 'recording', recorder);
  const busy = useRef(false); // ignores double taps on submit / save (FR-011)
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    recorder.on('interrupted', () => {
      setError('Recording was interrupted and was not saved. Tap to record again.');
      setPhase({ name: 'idle' });
    });
    recorder.on('limit', (rec) => {
      void hold(rec);
      setPhase({
        name: 'stopped',
        rec,
        note: 'Recording stopped at the 10-minute limit. You can submit it now.',
      });
    });
    return () => {
      alive.current = false;
    };
  }, [recorder]);

  async function poll(id: string, waiting: PendingStage[]): Promise<ItemStatus | null> {
    for (;;) {
      const s = await api.getItem(id);
      if (!alive.current) return null;
      if (!waiting.includes(s.stage)) return s;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  async function guarded(fn: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
      // A check that fails while an entry is being worked on must not leave a spinner with no way
      // forward: the entry is safe on the server, and the owner can check again.
      setPhase((p) => (p.name === 'processing' || p.name === 'saving' ? { name: 'offline', id: p.id, saving: p.name === 'saving' } : p));
    } finally {
      busy.current = false;
    }
  }

  const start = () =>
    guarded(async () => {
      try {
        await recorder.start();
        setMicDenied(false);
        setPhase({ name: 'recording' });
      } catch (e) {
        const reason = (e as { reason?: RecorderFailure }).reason ?? 'failed';
        setMicDenied(reason === 'denied');
        setError(MIC_MESSAGES[reason]);
      }
    });

  /** Written to storage at stop so it survives the app closing; if that fails it still lives in memory. */
  async function hold(rec: Recording) {
    try {
      await local.holdLocal(rec.id, rec.audio);
      onLocalChanged?.();
    } catch {
      // Not stored: the owner can still submit or discard it from here.
    }
  }

  const stop = () =>
    guarded(async () => {
      const rec = await recorder.stop();
      await hold(rec);
      setPhase({ name: 'stopped', rec });
    });

  async function toReview(id: string, via?: 'phone') {
    setPhase({ name: 'processing', id, via });
    const s = await poll(id, ['AWAITING_TRANSCRIPTION', 'AWAITING_COMPOSITION']);
    if (!s) return;
    if (s.stage !== 'READY_FOR_REVIEW') {
      // Silence: a retry cannot help, so offer to start over instead of "kept for a retry".
      if (s.lastFailure === 'EMPTY_TRANSCRIPT') return setPhase({ name: 'silent', id });
      setPhase({ name: 'idle' });
      setError(s.lastFailure ? `${FAILURE_MESSAGES[s.lastFailure]} ${NEEDS_ACTION}` : NEEDS_ACTION);
      return;
    }
    const review = await api.getReview(id);
    const remembered = cloudReasons?.get(id); // why the cloud was used, kept by the delivery that did it
    if (remembered) setCloudReason(remembered);
    setDraft(review.composed);
    setChosenDate(null);
    setConfirmDiscard(false);
    setPhase({ name: 'review', review });
  }

  const submit = (rec: Recording) =>
    guarded(async () => {
      await local.saveLocal(rec.id, rec.audio);
      onLocalChanged?.(); // out of the held folder, into the upload queue
      setCloudReason(undefined);
      let delivery: Delivery;
      try {
        delivery = await (deliver ?? cloudOnly(api, local))(rec.id, rec.audio, (step) => {
          if (!alive.current) return;
          setPhase(step.name === 'transcribing' ? { name: 'transcribing', id: rec.id, fraction: step.fraction } : { name: 'uploading', id: rec.id });
        });
      } catch (e) {
        // Not delivered: the recording stays queued on the phone, and can be submitted again from here or from Journal.
        if (alive.current) setPhase({ name: 'stopped', rec });
        throw e;
      }
      onLocalChanged?.(); // the server has it: kept for playback, no longer queued
      // Discarded while the phone worked on it: nothing was sent, and there is nothing to review.
      if (delivery.via === 'discarded') {
        if (alive.current) setPhase({ name: 'idle' });
        return;
      }
      setCloudReason(delivery.via === 'cloud' ? delivery.reason : undefined);
      await toReview(rec.id, delivery.via === 'phone' ? 'phone' : undefined);
    });

  useEffect(() => {
    if (resumeId) void guarded(() => toReview(resumeId));
  }, [resumeId]); // run once for the item being resumed

  async function waitForSave(id: string) {
    setPhase({ name: 'saving', id });
    const s = await poll(id, ['AWAITING_SAVE']);
    if (!s) return;
    if (s.stage === 'SAVED') {
      await local.deleteLocal(id); // Google Docs confirmed: the phone copy is no longer needed
      cloudReasons?.clear(id);
      onItemsChanged?.();
      return setPhase({ name: 'idle', saved: true, ...(s.savedUnder ? { savedUnder: s.savedUnder } : {}) });
    }
    setPhase({ name: 'idle' });
    setError(s.lastFailure ? `${FAILURE_MESSAGES[s.lastFailure]} ${NEEDS_ACTION}` : NEEDS_ACTION);
  }

  /** The date to send with the approval: the owner's choice, else the date heard; today's is left to the server. */
  const dateToSend = (review: ReviewPayload) => chosenDate ?? (review.journalDate?.source === 'HEARD' ? review.journalDate.date : null);
  const approve = (review: ReviewPayload) =>
    guarded(async () => {
      const { id } = review;
      const date = dateToSend(review);
      await (date ? api.approve(id, draft, date) : api.approve(id, draft));
      await waitForSave(id);
    });

  const [state, label] =
    phase.name === 'idle' && phase.saved
      ? (['saved', 'Saved to your journal'] as const)
      : phase.name === 'processing' && phase.via === 'phone'
        ? (['processing', 'Composing'] as const)
        : STATUS[phase.name];

  const alert = error && (
    <p role="alert" className="cl-error">
      {error}
    </p>
  );
  // The written path stays in the alert, so the owner still has it if Settings cannot be opened.
  const settingsAction = micDenied && error && openAppSettings && (
    <Button onClick={() => void openAppSettings().catch(() => {})}>Open app settings</Button>
  );

  if (phase.name === 'review') {
    const id = phase.review.id;
    // What was said did not settle one date, and the owner has not chosen yet: nothing can be approved.
    const needsDate = phase.review.journalDate?.source === 'QUESTION' && !chosenDate;
    return (
      <>
        <ScreenTitle title="Review entry" />
        {alert}
        <StatusBadge state={state} label={label} />
        <p className="cl-transcribed-by">{phase.review.transcribedBy === 'PHONE' ? 'Transcribed on this device' : 'Transcribed in the cloud'}</p>
        {phase.review.transcribedBy === 'CLOUD' && cloudReason && CLOUD_NOTICE[cloudReason] && <p role="note" className="cl-notice-line">{CLOUD_NOTICE[cloudReason]}</p>}
        <ReviewDate state={phase.review.journalDate} chosen={chosenDate} onChoose={setChosenDate} />
        <Playback key={id} load={() => local.loadLocal(id)} />
        <Panel
          title={<label htmlFor="cl-draft">Journal draft (editable)</label>}
          icon="pencil"
          className="cl-review"
        >
          <textarea
            id="cl-draft"
            rows={8}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Uncertain review={phase.review} />
        </Panel>
        <details className="cl-accordion">
          <summary>Original transcription</summary>
          <p className="cl-transcript">{phase.review.transcript}</p>
        </details>
        {!confirmDiscard && (
          <div className="cl-actions">
            <Button onClick={() => setConfirmDiscard(true)}>
              <Icon name="trash" />
              Discard
            </Button>
            <Button variant="primary" disabled={!draft.trim() || needsDate} aria-describedby={needsDate ? 'cl-needs-date' : undefined} onClick={() => approve(phase.review)}>
              <Icon name="check" />
              Approve &amp; save
            </Button>
            {needsDate && (
              <p id="cl-needs-date" className="cl-transcribed-by">
                Choose a date to approve this entry.
              </p>
            )}
          </div>
        )}
        {confirmDiscard && (
          <div role="group" aria-label="Confirm discard" className="cl-confirm">
            <p>This permanently deletes the recording, the transcription and the draft.</p>
            <Button
              variant="primary"
              onClick={() =>
                guarded(async () => {
                  await api.discard(id);
                  await local.deleteLocal(id);
                  cloudReasons?.clear(id);
                  onItemsChanged?.();
                  setConfirmDiscard(false);
                  setPhase({ name: 'idle' });
                })
              }
            >
              Delete permanently
            </Button>
            <Button onClick={() => setConfirmDiscard(false)}>Keep it</Button>
          </div>
        )}
      </>
    );
  }

  const recording = phase.name === 'recording';
  return (
    <>
      <ScreenTitle title="Today" meta={today()} />
      <section className="cl-stage" data-phase={phase.name} aria-label="Log entry">
        <StatusBadge state={state} label={label} />
        {phase.name === 'idle' && !phase.saved && (
          <p className="cl-stage__hint">
            Capture thoughts, ideas, reflections and daily notes — just talk.
          </p>
        )}
        {recording && (
          <div className="cl-stage__meter">
            <span className="cl-wave" aria-hidden="true">
              {levels.map((l, i) => (
                <span key={i} style={{ '--level': l.toFixed(2) } as CSSProperties} />
              ))}
            </span>
            <span className="cl-rec-line">
              <span className="cl-rec-dot" aria-hidden="true" />
              <span role="timer" aria-label="Recording time" className="cl-timer">
                {clock(elapsed)}
              </span>
            </span>
          </div>
        )}
        {alert}
        {settingsAction}
        {phase.name === 'idle' && phase.saved && phase.savedUnder && (
          <div className="cl-saved-under">
            <p>Saved under {longDate(phase.savedUnder.date)}</p>
            {openLink && (
              <Button
                onClick={() =>
                  void Promise.resolve(openLink(phase.savedUnder!.documentUrl)).catch(() => setError('Could not open the document. Please try again.'))
                }
              >
                Open the document
              </Button>
            )}
          </div>
        )}

        {phase.name === 'idle' && (
          <button type="button" className="cl-record" onClick={start}>
            <Icon name="mic" size={48} />
            <span>Tap to record</span>
          </button>
        )}
        {recording && (
          <button type="button" className="cl-record cl-record--active" onClick={stop}>
            <Icon name="stop" size={46} filled />
            <span>Tap to stop</span>
          </button>
        )}
        {phase.name === 'stopped' && (
          <div className="cl-stage__choices">
            {phase.note && <p>{phase.note}</p>}
            <Playback key={phase.rec.id} load={() => Promise.resolve(phase.rec.audio)} length={phase.rec.seconds} />
            <Button variant="primary" onClick={() => submit(phase.rec)}>
              Submit for transcription
            </Button>
            <Button
              onClick={() =>
                guarded(async () => {
                  await local.deleteLocal(phase.rec.id);
                  onLocalChanged?.();
                  setPhase({ name: 'idle' });
                })
              }
            >
              Discard recording
            </Button>
          </div>
        )}
        {phase.name === 'silent' && (
          <div className="cl-stage__choices">
            <p>{FAILURE_MESSAGES.EMPTY_TRANSCRIPT}</p>
            <Button
              variant="primary"
              onClick={() =>
                guarded(async () => {
                  await api.discard(phase.id);
                  await local.deleteLocal(phase.id);
                  onItemsChanged?.();
                  setPhase({ name: 'idle' });
                })
              }
            >
              Discard and record again
            </Button>
          </div>
        )}
        {phase.name === 'offline' && (
          <div className="cl-stage__choices">
            <p>Your entry is safe. Check the connection, then try again.</p>
            <Button variant="primary" onClick={() => guarded(() => (phase.saving ? waitForSave(phase.id) : toReview(phase.id)))}>
              Try again
            </Button>
          </div>
        )}
        {phase.name === 'transcribing' && phase.fraction !== undefined && (
          <progress className="cl-progress" aria-label="Transcribing progress" max={100} value={Math.round(phase.fraction * 100)} />
        )}
        {(phase.name === 'processing' || phase.name === 'transcribing' || phase.name === 'saving') && (
          <span className="cl-working" aria-hidden="true" />
        )}
      </section>
    </>
  );
}

/** Seconds since `active` became true, updated each second; 0 when inactive. */
function useElapsed(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return setSeconds(0);
    const startedAt = Date.now();
    setSeconds(0);
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [active]);
  return seconds;
}

const BARS = 15;
const SAMPLE_MS = 100;
const SILENT: number[] = new Array(BARS).fill(0);

/**
 * The last BARS microphone levels, newest on the right, sampled every SAMPLE_MS while recording,
 * so the waveform scrolls with the voice. All bars rest at 0 otherwise.
 */
function useLevels(active: boolean, recorder: { level?: () => number }) {
  const [levels, setLevels] = useState<number[]>(SILENT);
  useEffect(() => {
    if (!active) return;
    setLevels(SILENT);
    const t = setInterval(
      () => setLevels((prev) => [...prev.slice(1), recorder.level?.() ?? 0]),
      SAMPLE_MS,
    );
    return () => clearInterval(t);
  }, [active, recorder]);
  return active ? levels : SILENT;
}

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (s: number) =>
  `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
const today = () =>
  new Date()
    .toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
    .replace(/,/g, '');
