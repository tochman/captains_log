import { useEffect, useRef, useState } from 'react';
import type { ItemStatus, PendingStage, ReviewPayload } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import type { Recorder, Recording, RecorderFailure } from '../capture/recorder';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { StatusBadge, type StatusState } from '../ui/StatusBadge';

type Api = Pick<ApiClient, 'uploadAudio' | 'getItem' | 'getReview' | 'approve' | 'discard'>;
type Local = { saveLocal: (id: string, a: Blob) => Promise<void>; deleteLocal: (id: string) => Promise<void> };

type Phase =
  | { name: 'idle'; saved?: boolean }
  | { name: 'recording' }
  | { name: 'stopped'; rec: Recording; note?: string }
  | { name: 'processing'; id: string }
  | { name: 'review'; review: ReviewPayload }
  | { name: 'saving'; id: string };

const MIC_MESSAGES: Record<RecorderFailure, string> = {
  denied: "Captain's Log needs microphone access to record. Allow it in Settings › Apps › Captain's Log › Permissions, then try again.",
  unavailable: 'No microphone is available. Check that no other app is using it, then try again.',
  failed: 'Recording could not start. Please try again.',
};
const NEEDS_ACTION = 'This entry could not be finished right now. It is kept safely and you can retry it from Pending.';

const STATUS: Record<Phase['name'], [StatusState, string]> = {
  idle: ['idle', 'Ready to record'],
  recording: ['recording', 'Recording'],
  stopped: ['idle', 'Recording stopped'],
  processing: ['processing', 'Transcribing and composing'],
  review: ['review', 'Ready for review'],
  saving: ['saving', 'Saving'],
};

const errorText = (e: unknown) => (e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');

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
}: {
  api: Api;
  recorder: Recorder;
  local: Local;
  pollMs?: number;
  /** Continue an existing item (from Pending) instead of recording. */
  resumeId?: string;
}) {
  const [phase, setPhase] = useState<Phase>(resumeId ? { name: 'processing', id: resumeId } : { name: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const busy = useRef(false); // ignores double taps on submit / save (FR-011)
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    recorder.on('interrupted', () => {
      setError('Recording was interrupted and was not saved. Tap to record again.');
      setPhase({ name: 'idle' });
    });
    recorder.on('limit', (rec) => setPhase({ name: 'stopped', rec, note: 'Recording stopped at the 10-minute limit. You can submit it now.' }));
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
    } finally {
      busy.current = false;
    }
  }

  const start = () =>
    guarded(async () => {
      try {
        await recorder.start();
        setPhase({ name: 'recording' });
      } catch (e) {
        setError(MIC_MESSAGES[(e as { reason?: RecorderFailure }).reason ?? 'failed']);
      }
    });

  const stop = () => guarded(async () => setPhase({ name: 'stopped', rec: await recorder.stop() }));

  async function toReview(id: string) {
    setPhase({ name: 'processing', id });
    const s = await poll(id, ['AWAITING_TRANSCRIPTION', 'AWAITING_COMPOSITION']);
    if (!s) return;
    if (s.stage !== 'READY_FOR_REVIEW') {
      setPhase({ name: 'idle' });
      setError(NEEDS_ACTION);
      return;
    }
    const review = await api.getReview(id);
    setDraft(review.composed);
    setPhase({ name: 'review', review });
  }

  const submit = (rec: Recording) =>
    guarded(async () => {
      await local.saveLocal(rec.id, rec.audio);
      await api.uploadAudio(rec.id, rec.audio);
      await local.deleteLocal(rec.id); // the server has it now
      await toReview(rec.id);
    });

  useEffect(() => {
    if (resumeId) void guarded(() => toReview(resumeId));
  }, [resumeId]); // run once for the item being resumed

  const approve = (id: string) =>
    guarded(async () => {
      await api.approve(id, draft);
      setPhase({ name: 'saving', id });
      const s = await poll(id, ['AWAITING_SAVE']);
      if (!s) return;
      if (s.stage === 'SAVED') return setPhase({ name: 'idle', saved: true });
      setPhase({ name: 'idle' });
      setError(NEEDS_ACTION);
    });

  const [state, label] = phase.name === 'idle' && phase.saved ? (['saved', 'Saved to your journal'] as const) : STATUS[phase.name];

  return (
    <Panel title="Log entry">
      <StatusBadge state={state} label={label} />
      {error && (
        <p role="alert" className="cl-error">
          {error}
        </p>
      )}

      {phase.name === 'idle' && (
        <Button variant="primary" className="cl-record" onClick={start}>
          Tap to record
        </Button>
      )}

      {phase.name === 'recording' && (
        <Button variant="primary" className="cl-record cl-record--active" onClick={stop}>
          Stop recording
        </Button>
      )}

      {phase.name === 'stopped' && (
        <>
          {phase.note && <p>{phase.note}</p>}
          <Button variant="primary" onClick={() => submit(phase.rec)}>
            Submit for transcription
          </Button>
          <Button
            onClick={() =>
              guarded(async () => {
                await local.deleteLocal(phase.rec.id);
                setPhase({ name: 'idle' });
              })
            }
          >
            Discard recording
          </Button>
        </>
      )}

      {phase.name === 'review' && (
        <div className="cl-review">
          <label htmlFor="cl-draft">Journal draft (editable)</label>
          <textarea id="cl-draft" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <Uncertain review={phase.review} />
          <h3>Original transcription</h3>
          <p className="cl-transcript">{phase.review.transcript}</p>
          <Button variant="primary" disabled={!draft.trim()} onClick={() => approve(phase.review.id)}>
            Approve and save
          </Button>
          <Button
            onClick={() =>
              guarded(async () => {
                await api.discard(phase.review.id);
                setPhase({ name: 'idle' });
              })
            }
          >
            Discard entry
          </Button>
        </div>
      )}
    </Panel>
  );
}
