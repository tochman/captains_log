import { useState } from 'react';
import type { ApiClient } from '../api/client';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Playback } from '../ui/Playback';
import type { Step } from '../transcribe/deliver';

type Local = {
  loadLocal: (id: string) => Promise<Blob | null>;
  saveLocal: (id: string, audio: Blob) => Promise<void>;
  deleteLocal: (id: string) => Promise<void>;
  markReceived: (id: string) => Promise<void>;
};

const message = (e: unknown) => (e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');

/**
 * Recordings that are on this device and not yet with the server (FR-012, FR-012a, FR-038, FR-039):
 * stopped but not yet submitted, or queued after an upload that failed. Each can be played, sent
 * (again) or discarded, and a discard asks first. Nothing is uploaded without the owner's say-so
 * except the queue, which is retried when the app comes back to the front.
 */
export function OnPhone({
  held,
  queued,
  local,
  api,
  deliver,
  onUploaded,
  onChanged,
}: {
  held: string[];
  queued: string[];
  local: Local;
  api: Pick<ApiClient, 'uploadAudio'>;
  /** Gets a recording to the server: transcribed on the phone, or uploaded for the cloud (spec 007). Without it, the recording is uploaded. */
  deliver?: (id: string, audio: Blob, onStep?: (s: Step) => void) => Promise<unknown>;
  /** The server has the recording: a held one opens for review, a queued one reloads the list. */
  onUploaded: (id: string, from: 'held' | 'queued') => void;
  /** What is on the phone changed: counts and lists need a refresh. */
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** What the phone is doing with a recording right now, in words, by recording. */
  const [steps, setSteps] = useState<Record<string, string>>({});
  const showStep = (id: string, s: Step) =>
    setSteps((all) => ({ ...all, [id]: s.name === 'uploading' ? 'Sending to the server' : `Transcribing on this device${s.fraction !== undefined ? `, ${Math.round(s.fraction * 100)}%` : ''}` }));

  async function guard(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    }
  }

  const send = (id: string, from: 'held' | 'queued') =>
    guard(async () => {
      const audio = await local.loadLocal(id);
      if (!audio) {
        setError('This recording is no longer on this device.');
        return onChanged();
      }
      if (from === 'held') await local.saveLocal(id, audio); // into the upload queue; the held copy goes
      if (deliver) {
        try {
          const result = (await deliver(id, audio, (s) => showStep(id, s))) as { via?: string } | undefined; // marks it received itself
          if (result?.via === 'discarded') return onChanged(); // gone while the device worked on it: nothing to open
        } finally {
          setSteps((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)));
        }
      } else {
        await api.uploadAudio(id, audio);
        await local.markReceived(id); // the server has it; kept for playback until saved or discarded
      }
      onChanged();
      onUploaded(id, from);
    });

  const rows = [...held.map((id) => ({ id, from: 'held' as const })), ...queued.map((id) => ({ id, from: 'queued' as const }))];
  if (!rows.length) return null;
  return (
    <Panel title="Recordings on this device" icon="mic" tone="attention">
      {error && (
        <p role="alert" className="cl-error">
          {error}
        </p>
      )}
      <ul aria-label="Recordings on this device" className="cl-pending">
        {rows.map(({ id, from }) => (
          <li key={id} className="cl-pending__item" aria-label={`Recording ${id.slice(0, 8)}`}>
            <div className="cl-pending__head">
              <Icon name="mic" />
              <div>
                <strong>Voice note</strong>
                <span>{from === 'held' ? 'Not yet submitted' : 'Waiting to upload'}</span>
              </div>
            </div>
            <Playback load={() => local.loadLocal(id)} />
            {steps[id] && <p role="status">{steps[id]}</p>}
            <div className="cl-actions">
              <Button variant="primary" disabled={steps[id] !== undefined} onClick={() => send(id, from)}>
                {from === 'held' ? 'Submit for transcription' : 'Upload again'}
              </Button>
              <Button onClick={() => setConfirming(id)}>Discard…</Button>
            </div>
            {confirming === id && (
              <div role="group" aria-label="Confirm discard" className="cl-confirm">
                <p>This permanently deletes the recording on this device.</p>
                <Button
                  variant="primary"
                  onClick={() =>
                    guard(async () => {
                      await local.deleteLocal(id);
                      setConfirming(null);
                      onChanged();
                    })
                  }
                >
                  Delete permanently
                </Button>
                <Button onClick={() => setConfirming(null)}>Keep it</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
