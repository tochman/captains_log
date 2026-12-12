import { useEffect, useState } from 'react';
import { CATALOGUE, REQUIRED, REQUIRED_BYTES } from '../transcribe/catalogue';
import type { ManagerState, ModelManager } from '../transcribe/manager';
import type { SettingsStore } from '../transcribe/settings';
import type { DownloadFailure, ModelState, TranscriptionSettings } from '../transcribe/types';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;
const percent = (bytes: number, total: number) => Math.min(100, Math.round((bytes / total) * 100));

const FAILURE: Record<DownloadFailure, (needed?: number) => string> = {
  space: (needed) => `Not enough free space: about ${mb(needed ?? REQUIRED_BYTES)} is needed. Free some space and try again.`,
  checksum: () => 'A downloaded file did not match what the app expects, so it was deleted and not used. Try again.',
  network: () => 'The download needs Wi-Fi (or allow mobile data below) and a connection.',
  cancelled: () => 'The download was cancelled.',
  unknown: () => 'The download did not finish. Please try again.',
};

const stateWords = (m: ModelState): string => {
  switch (m.state) {
    case 'missing':
      return 'Not downloaded';
    case 'downloading':
      return `Downloading ${percent(m.bytes, m.total)}%`;
    case 'paused':
      return `Paused at ${percent(m.bytes, m.total)}%`;
    case 'verifying':
      return 'Checking the file…';
    case 'ready':
      return 'Ready';
    case 'failed':
      return m.reason === 'checksum' ? 'The file could not be used' : 'Download failed';
  }
};

function useStore<T>(subscribe: (cb: (v: T) => void) => () => void, get: () => T): T {
  const [value, setValue] = useState(get);
  useEffect(() => {
    setValue(get());
    return subscribe(setValue);
  }, []);
  return value;
}

/** Settings › Transcription: the speech models on this phone, and how recordings are transcribed (spec 007). */
export function SettingsTranscription({ manager, settings }: { manager: ModelManager; settings: SettingsStore }) {
  const state: ManagerState = useStore(manager.subscribe, manager.get);
  const prefs: TranscriptionSettings = useStore(settings.subscribe, settings.get);
  useEffect(() => void manager.refresh(), [manager]);

  const ready = (id: string) => state.models[id as keyof typeof state.models].state === 'ready';
  const allReady = REQUIRED.every((m) => ready(m.id));
  const downloading = state.busy !== null;

  let summary: string;
  if (!state.loaded) summary = 'Checking this phone…';
  else if (!state.supported) summary = 'Transcribing on this phone is not available on this phone. Your recordings are transcribed in the cloud.';
  else if (prefs.localTranscription === 'cloud-only') summary = 'Cloud only is on: recordings are uploaded to the transcription provider. Turn it off to transcribe on this phone.';
  else if (allReady) summary = 'Ready. Recordings are transcribed on this phone, and only the text is sent on.';
  else summary = `Not set up. Download the speech models (about ${mb(REQUIRED_BYTES)}) to transcribe on this phone. Until then the cloud transcribes your recordings.`;

  return (
    <Panel title="Transcription" icon="mic" className="cl-transcription">
      {!state.loaded ? <p role="status">{summary}</p> : <p>{summary}</p>}
      {state.error && (
        <p role="alert" className="cl-error">
          {FAILURE[state.error.kind](state.error.neededBytes)}
        </p>
      )}
      {state.loaded && state.supported && (
        <>
          <ul aria-label="Speech models" className="cl-models">
            {CATALOGUE.map((m) => {
              const s = state.models[m.id];
              return (
                <li key={m.id} aria-label={m.name} className="cl-models__item">
                  <div>
                    <strong>{m.name}</strong> <span>{mb(m.bytes)}</span>
                    {!m.required && <span> · optional</span>}
                  </div>
                  <div>{stateWords(s)}</div>
                  {(s.state === 'downloading' || s.state === 'paused') && (
                    <progress className="cl-progress" aria-label={`Downloading ${m.name.toLowerCase()}`} max={100} value={percent(s.bytes, s.total)} />
                  )}
                  <div className="cl-actions">
                    {s.state === 'downloading' && <Button onClick={() => manager.cancel(m.id)} aria-label={`Cancel download of ${m.name}`}>Cancel</Button>}
                    {(s.state === 'missing' || s.state === 'failed') && !downloading && (
                      <Button onClick={() => manager.downloadModel(m.id)} aria-label={`Download ${m.name}`}>
                        Download
                      </Button>
                    )}
                    {s.state === 'paused' && !downloading && (
                      <Button onClick={() => manager.downloadModel(m.id)} aria-label={`Resume download of ${m.name}`}>
                        Resume
                      </Button>
                    )}
                    {s.state === 'ready' && (
                      <Button onClick={() => manager.remove(m.id)} aria-label={`Remove ${m.name}`}>
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!allReady && !downloading && (
            <Button variant="primary" onClick={() => manager.downloadDefaults()}>
              Download speech models
            </Button>
          )}
        </>
      )}
      {state.loaded && state.supported && (
        <div className="cl-switches">
          <label className="cl-switch">
            <input type="checkbox" role="switch" checked={prefs.localTranscription === 'cloud-only'} onChange={(e) => settings.set({ localTranscription: e.target.checked ? 'cloud-only' : 'on' })} />
            <span>Use the cloud only</span>
          </label>
          <label className="cl-switch">
            <input type="checkbox" role="switch" checked={prefs.mobileData} onChange={(e) => settings.set({ mobileData: e.target.checked })} />
            <span>Allow downloads over mobile data</span>
          </label>
          <label className="cl-switch">
            <input
              type="checkbox"
              role="switch"
              checked={prefs.betterSwedish && ready('sv-kb-small')}
              disabled={!ready('sv-kb-small')}
              onChange={(e) => settings.set({ betterSwedish: e.target.checked })}
            />
            <span>Use better Swedish</span>
          </label>
        </div>
      )}
    </Panel>
  );
}
