import { useEffect, useRef, useState } from 'react';
import type { ItemStatus, PendingStage, ReviewPayload } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import type { Recorder, Recording, RecorderFailure } from '../capture/recorder';
import type { Me } from '@captains-log/shared';
import { Button } from '../ui/Button';
import { Destination } from '../ui/Destination';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { ScreenTitle } from '../ui/ScreenTitle';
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
  googleStatus,
  attentionCount = 0,
}: {
  api: Api;
  recorder: Recorder;
  local: Local;
  pollMs?: number;
  /** Continue an existing item (from Pending) instead of recording. */
  resumeId?: string;
  /** For the status panel and the destination card; unknown when not given. */
  googleStatus?: Me['google']['status'];
  attentionCount?: number;
}) {
  const [phase, setPhase] = useState<Phase>(resumeId ? { name: 'processing', id: resumeId } : { name: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const elapsed = useElapsed(phase.name === 'recording');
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
    setConfirmDiscard(false);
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
  const connected = googleStatus === 'CONNECTED';
  const google = googleStatus === undefined ? null : connected ? 'Connected' : 'Not connected';

  const alert = error && (
    <p role="alert" className="cl-error">
      {error}
    </p>
  );

  if (phase.name === 'review') {
    const id = phase.review.id;
    return (
      <>
        <ScreenTitle title="Review entry" />
        {alert}
        <StatusBadge state={state} label={label} />
        <Panel title="Transcript (original)" icon="mic">
          <p className="cl-transcript">{phase.review.transcript}</p>
        </Panel>
        <Panel title={<label htmlFor="cl-draft">Journal draft (editable)</label>} icon="pencil" className="cl-review">
          <textarea id="cl-draft" rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <Uncertain review={phase.review} />
        </Panel>
        <div className="cl-actions">
          <Button onClick={() => setConfirmDiscard(true)}>
            <Icon name="trash" />
            Discard
          </Button>
          <Button variant="primary" disabled={!draft.trim()} onClick={() => approve(id)}>
            <Icon name="check" />
            Approve &amp; save
          </Button>
        </div>
        {confirmDiscard && (
          <div role="group" aria-label="Confirm discard" className="cl-confirm">
            <p>This permanently deletes the recording, the transcription and the draft.</p>
            <Button
              variant="primary"
              onClick={() =>
                guarded(async () => {
                  await api.discard(id);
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
        <Destination title="Save to Google Docs" detail="Captain’s Log journal" status={googleStatus} />
      </>
    );
  }

  const recording = phase.name === 'recording';
  return (
    <>
      <ScreenTitle title="Today" meta={today()} />
      <section className="cl-stage" data-phase={phase.name} aria-label="Log entry">
        <StatusBadge state={state} label={label} />
        {phase.name === 'idle' && !phase.saved && <p className="cl-stage__hint">Capture thoughts, ideas, reflections and daily notes — just talk.</p>}
        {recording && (
          <div className="cl-stage__meter">
            <span className="cl-wave" aria-hidden="true">
              {Array.from({ length: 15 }, (_, i) => (
                <span key={i} style={{ animationDelay: `${(i % 5) * 120}ms` }} />
              ))}
            </span>
            <span role="timer" aria-label="Recording time" className="cl-timer">
              {clock(elapsed)}
            </span>
          </div>
        )}
        {alert}

        {phase.name === 'idle' && (
          <button type="button" className="cl-record" onClick={start}>
            <Icon name="mic" size={56} />
            <span>Tap to record</span>
          </button>
        )}
        {recording && (
          <button type="button" className="cl-record cl-record--active" onClick={stop}>
            <Icon name="stop" size={52} />
            <span>Tap to stop</span>
          </button>
        )}
        {phase.name === 'stopped' && (
          <div className="cl-stage__choices">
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
          </div>
        )}
        {(phase.name === 'processing' || phase.name === 'saving') && <span className="cl-working" aria-hidden="true" />}
      </section>

      <Panel title="Status" className="cl-status-panel">
        <dl className="cl-status-list">
          <div>
            <dt>Voice capture</dt>
            <dd>{recording ? 'Active' : phase.name === 'idle' ? 'Ready' : 'Busy'}</dd>
          </div>
          {google && (
            <div>
              <dt>Destination</dt>
              <dd>
                Google Docs <span data-ok={connected}>{google}</span>
              </dd>
            </div>
          )}
          <div>
            <dt>Needs attention</dt>
            <dd>{attentionCount}</dd>
          </div>
        </dl>
      </Panel>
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

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (s: number) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(/,/g, '');
