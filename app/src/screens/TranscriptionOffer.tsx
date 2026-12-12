import { useEffect, useState } from 'react';
import { REQUIRED_BYTES } from '../transcribe/catalogue';
import type { ModelManager, ManagerState } from '../transcribe/manager';
import type { OfferFlag } from '../transcribe/offer';
import type { SettingsStore } from '../transcribe/settings';
import { REQUIRED } from '../transcribe/catalogue';
import { Button } from '../ui/Button';

/**
 * Asked once after sign-in: download the speech models so recordings are transcribed on this phone.
 * Nothing is downloaded until the owner taps Download; "Not now" is final, and Settings still has the
 * button (spec 007 FR-L03).
 */
export function TranscriptionOffer({ manager, settings, offer }: { manager: ModelManager; settings: SettingsStore; offer: OfferFlag }) {
  const [state, setState] = useState<ManagerState>(manager.get());
  const [prefs, setPrefs] = useState(settings.get());
  const [seen, setSeen] = useState(offer.seen());
  useEffect(() => {
    const off = [manager.subscribe(setState), settings.subscribe(setPrefs)];
    void manager.refresh();
    return () => off.forEach((f) => f());
  }, [manager, settings]);

  const allReady = REQUIRED.every((m) => state.models[m.id].state === 'ready');
  if (seen || !state.loaded || !state.supported || allReady || prefs.localTranscription === 'cloud-only') return null;

  const close = () => {
    offer.markSeen();
    setSeen(true);
  };
  return (
    <section className="cl-notice" aria-label="Transcribe on this phone">
      <p>
        <strong>Transcribe on this phone.</strong> Download the speech models (about {Math.round(REQUIRED_BYTES / 1_000_000)} MB) and your recordings are turned into text here, so the audio never leaves your phone. Wi-Fi only, unless you allow mobile data in Settings.
      </p>
      <div className="cl-actions">
        <Button
          variant="primary"
          onClick={() => {
            close();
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
