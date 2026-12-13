import { useEffect, useState } from 'react';
import { CATALOGUE, REQUIRED, REQUIRED_BYTES } from '../transcribe/catalogue';
import type { ModelManager, ManagerState } from '../transcribe/manager';
import { FAILURE, mb, percent } from '../transcribe/messages';
import type { OfferFlag } from '../transcribe/offer';
import type { SettingsStore } from '../transcribe/settings';
import { Button } from '../ui/Button';

/**
 * Asked once after sign-in: download the speech models so recordings are transcribed on this device. Nothing is
 * downloaded until the owner taps Download; "Not now" is final, and Settings still has the button (spec 007 FR-L03).
 * After Download it stays, as a progress line with Cancel, until the models are there or the download stops, and says
 * plainly why it stopped (FR-L04): the owner is not left to find out in Settings.
 */
export function TranscriptionOffer({ manager, settings, offer }: { manager: ModelManager; settings: SettingsStore; offer: OfferFlag }) {
  const [state, setState] = useState<ManagerState>(manager.get());
  const [prefs, setPrefs] = useState(settings.get());
  const [seen, setSeen] = useState(offer.seen());
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const off = [manager.subscribe(setState), settings.subscribe(setPrefs)];
    void manager.refresh();
    return () => off.forEach((f) => f());
  }, [manager, settings]);

  const allReady = REQUIRED.every((m) => state.models[m.id].state === 'ready');
  if (!state.loaded || !state.supported || allReady || prefs.localTranscription === 'cloud-only') return null;

  if (started) {
    const model = CATALOGUE.find((m) => m.id === state.busy);
    const current = model && state.models[model.id];
    const paused = REQUIRED.map((m) => ({ m, s: state.models[m.id] })).find(({ s }) => s.state === 'paused');
    return (
      <section className="cl-notice" aria-label="Downloading speech models">
        {model && current && (current.state === 'downloading' || current.state === 'verifying') ? (
          <>
            <p>
              Downloading speech models: {model.name} ({mb(model.bytes)})
              {current.state === 'downloading' ? `, ${percent(current.bytes, current.total)}%` : ', checking the file…'}
            </p>
            {current.state === 'downloading' && <progress className="cl-progress" aria-label={`Downloading ${model.name.toLowerCase()}`} max={100} value={percent(current.bytes, current.total)} />}
            <div className="cl-actions">
              <Button onClick={() => manager.cancel(model.id)} aria-label={`Cancel download of ${model.name}`}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            {state.error && (
              <p role="alert" className="cl-error">
                {FAILURE[state.error.kind](state.error.neededBytes)}
              </p>
            )}
            {!state.error && paused && <p>Paused: {paused.m.name} was stopped at {paused.s.state === 'paused' ? percent(paused.s.bytes, paused.s.total) : 0}%.</p>}
            <div className="cl-actions">
              <Button variant="primary" onClick={() => void manager.downloadDefaults()}>
                {paused ? 'Resume' : 'Try again'}
              </Button>
            </div>
          </>
        )}
      </section>
    );
  }

  if (seen) return null;
  const close = () => {
    offer.markSeen();
    setSeen(true);
  };
  return (
    <section className="cl-notice" aria-label="Transcribe on this device">
      <p>
        <strong>Transcribe on this device.</strong> Download the speech models (about {Math.round(REQUIRED_BYTES / 1_000_000)} MB) and your recordings are turned into text here, so the audio normally stays on your device. Wi-Fi only, unless you allow mobile data in Settings.
      </p>
      <div className="cl-actions">
        <Button
          variant="primary"
          onClick={() => {
            close();
            setStarted(true);
            void manager.downloadDefaults();
          }}
        >
          Download
        </Button>
        <Button onClick={close}>Not now</Button>
      </div>
    </section>
  );
}
