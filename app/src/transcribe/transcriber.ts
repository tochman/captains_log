import { chooseLanguage } from './language';
import { modelFor, routeBeforeListening } from './router';
import { EngineError, type CloudReason, type LocalEngine, type Outcome, type TranscriptionSettings } from './types';

const REASONS = { engine: 'engine-failed', memory: 'low-memory', model: 'model-damaged' } as const;
const cloud = (reason: CloudReason): Outcome => ({ route: 'cloud', reason });
const failure = (e: unknown): Outcome => cloud(e instanceof EngineError ? REASONS[e.reason] : 'engine-failed');

/**
 * Turns a recording into text on the phone, or says the cloud must (spec 007). It never throws: every
 * way the local path can fail ends in `{ route: 'cloud', reason }`. One recording is worked on at a
 * time, in order (FR-L15). A slow engine is waited for: slowness alone never hands a recording to the
 * cloud (FR-L07). `recording` is a path inside the app's private files.
 */
export function createLocalTranscriber(d: { engine: LocalEngine | null; settings: () => TranscriptionSettings }) {
  async function runOnce(recording: string, onProgress?: (fraction: number) => void): Promise<Outcome> {
    const settings = d.settings();
    if (settings.localTranscription === 'cloud-only') return cloud('cloud-only');
    if (!d.engine) return cloud('unsupported-device');
    try {
      const status = await d.engine.status();
      const first = routeBeforeListening({ settings, status });
      if (first.route === 'cloud') return first;
      const language = chooseLanguage(await d.engine.detectLanguage(recording, first.detect));
      if (language === 'other') return cloud('language');
      const model = modelFor(language, settings, status);
      if (!model) return cloud('no-model');
      const { text } = await d.engine.transcribe(recording, model, language, onProgress);
      if (!text.trim()) return cloud('empty');
      return { route: 'phone', text, language };
    } catch (e) {
      return failure(e);
    }
  }

  let tail: Promise<unknown> = Promise.resolve();
  return {
    run(recording: string, onProgress?: (fraction: number) => void): Promise<Outcome> {
      const result = tail.then(() => runOnce(recording, onProgress));
      tail = result;
      return result;
    },
  };
}

export type LocalTranscriber = ReturnType<typeof createLocalTranscriber>;
