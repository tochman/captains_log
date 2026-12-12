import type { EngineStatus, Language, ModelId, TranscriptionSettings } from './types';

const ready = (status: EngineStatus, id: ModelId) => status.models[id].state === 'ready';

/**
 * The first decision, before the recording is listened to: the cloud for the owner's choice, for a
 * phone that cannot run the engine, or for missing models; otherwise listen to the start of it
 * (spec 007 FR-L07, FR-L14).
 */
export function routeBeforeListening(i: { settings: TranscriptionSettings; status: EngineStatus | null }):
  | { route: 'listen'; detect: ModelId }
  | { route: 'cloud'; reason: 'cloud-only' | 'unsupported-device' | 'no-model' } {
  if (i.settings.localTranscription === 'cloud-only') return { route: 'cloud', reason: 'cloud-only' };
  if (!i.status || !i.status.supported) return { route: 'cloud', reason: 'unsupported-device' };
  if (!ready(i.status, 'detect-tiny') || !(ready(i.status, 'sv-kb-base') || ready(i.status, 'sv-kb-small') || ready(i.status, 'en-base'))) {
    return { route: 'cloud', reason: 'no-model' };
  }
  return { route: 'listen', detect: 'detect-tiny' };
}

/** The model that transcribes a recording in this language, or null when it is not on the phone. */
export function modelFor(language: Language, settings: TranscriptionSettings, status: EngineStatus): ModelId | null {
  if (language === 'en') return ready(status, 'en-base') ? 'en-base' : null;
  if (settings.betterSwedish && ready(status, 'sv-kb-small')) return 'sv-kb-small';
  return ready(status, 'sv-kb-base') ? 'sv-kb-base' : null;
}
