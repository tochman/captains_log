import { EngineError, type EngineStatus, type Language, type LocalEngine, type ModelId } from '../../src/transcribe/types';
import { statusWith } from './engine-status';

export interface FakeEngineOptions {
  status?: EngineStatus;
  /** Probabilities of Swedish and English for any recording. */
  language?: { sv: number; en: number };
  text?: string;
  detectError?: unknown;
  transcribeError?: unknown;
  statusError?: unknown;
  /** Resolve a call only when this promise does (to make it slow). */
  gate?: Promise<void>;
}

/** A stand-in for the native engine: records what it was asked, never touches audio. Fictional text only. */
export function createFakeEngine(o: FakeEngineOptions = {}) {
  const calls: { kind: 'status' | 'detect' | 'transcribe'; model?: ModelId; language?: Language; recording?: string }[] = [];
  let running = 0;
  let maxRunning = 0;
  async function work<T>(fn: () => T | Promise<T>): Promise<T> {
    running++;
    maxRunning = Math.max(maxRunning, running);
    try {
      await o.gate;
      await Promise.resolve();
      return await fn();
    } finally {
      running--;
    }
  }
  const engine: LocalEngine = {
    status: async () => {
      calls.push({ kind: 'status' });
      if (o.statusError) throw o.statusError;
      return o.status ?? statusWith();
    },
    download: async () => {},
    cancel: async () => {},
    remove: async () => {},
    detectLanguage: (recording, model) =>
      work(() => {
        calls.push({ kind: 'detect', model, recording });
        if (o.detectError) throw o.detectError;
        return o.language ?? { sv: 0.95, en: 0.01 };
      }),
    transcribe: (recording, model, language, onProgress) =>
      work(() => {
        calls.push({ kind: 'transcribe', model, language, recording });
        if (o.transcribeError) throw o.transcribeError;
        onProgress?.(0.5);
        onProgress?.(1);
        return { text: o.text ?? 'Fictional dictation, made up for a test.' };
      }),
    onDownloadProgress: () => () => {},
  };
  return { engine, calls, maxRunning: () => maxRunning };
}

export const engineError = (reason: 'engine' | 'memory' | 'model') => new EngineError(reason);
