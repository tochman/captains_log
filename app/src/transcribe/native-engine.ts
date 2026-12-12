import { CATALOGUE } from './catalogue';
import {
  DownloadError,
  EngineError,
  type DownloadFailure,
  type EngineFailure,
  type EngineStatus,
  type Language,
  type LocalEngine,
  type ModelId,
  type ModelState,
} from './types';

type ListenerHandle = { remove: () => Promise<void> };

/** The Capacitor plugin `Transcribe` (Android), as contracts/plugin.md defines it. */
export interface TranscribePlugin {
  status(): Promise<{
    supported: boolean;
    reason?: 'abi' | 'api' | 'memory';
    freeBytes: number;
    models: { id: ModelId; state: ModelState['state']; bytes?: number; total?: number; reason?: DownloadFailure }[];
  }>;
  download(o: { id: ModelId; mobileData: boolean }): Promise<void>;
  cancel(o: { id: ModelId }): Promise<void>;
  remove(o: { id: ModelId }): Promise<void>;
  detectLanguage(o: { path: string; model: ModelId }): Promise<{ sv: number; en: number }>;
  transcribe(o: { path: string; model: ModelId; language: Language }): Promise<{ text: string }>;
  addListener(event: 'progress', cb: (e: { id: ModelId; bytes: number; total: number }) => void): Promise<ListenerHandle>;
  addListener(event: 'transcribing', cb: (e: { fraction: number }) => void): Promise<ListenerHandle>;
}

const code = (e: unknown) => (e as { code?: string })?.code ?? (e as Error)?.message;
const DOWNLOAD: DownloadFailure[] = ['space', 'network', 'checksum', 'cancelled'];
const ENGINE: EngineFailure[] = ['engine', 'memory', 'model'];
const downloadFailure = (e: unknown) => new DownloadError(DOWNLOAD.find((r) => r === code(e)) ?? 'unknown');
const engineFailure = (e: unknown) => new EngineError(ENGINE.find((r) => r === code(e)) ?? 'engine');

function modelState(m: { state: ModelState['state']; bytes?: number; total?: number; reason?: DownloadFailure }): ModelState {
  switch (m.state) {
    case 'downloading':
    case 'paused':
      return { state: m.state, bytes: m.bytes ?? 0, total: m.total ?? 0 };
    case 'failed':
      return { state: 'failed', reason: m.reason ?? 'unknown' };
    default:
      return { state: m.state };
  }
}

/** Adapts the plugin to the engine the rest of the app uses. No plugin (a browser) means no engine. */
export function createNativeEngine(plugin: TranscribePlugin | null): LocalEngine | null {
  if (!plugin) return null;
  return {
    async status(): Promise<EngineStatus> {
      const s = await plugin.status();
      const models = Object.fromEntries(CATALOGUE.map((m) => [m.id, { state: 'missing' } as ModelState])) as EngineStatus['models'];
      for (const m of s.models) models[m.id] = modelState(m);
      return { supported: s.supported, reason: s.reason, freeBytes: s.freeBytes, models };
    },
    download: (id, o) => plugin.download({ id, mobileData: o.mobileData }).catch((e) => Promise.reject(downloadFailure(e))),
    cancel: (id) => plugin.cancel({ id }),
    remove: (id) => plugin.remove({ id }),
    detectLanguage: (path, model) => plugin.detectLanguage({ path, model }).catch((e) => Promise.reject(engineFailure(e))),
    async transcribe(path, model, language, onProgress) {
      const handle = onProgress ? await plugin.addListener('transcribing', (e) => onProgress(e.fraction)) : null;
      try {
        return await plugin.transcribe({ path, model, language });
      } catch (e) {
        throw engineFailure(e);
      } finally {
        void handle?.remove();
      }
    },
    onDownloadProgress(cb) {
      const handle = plugin.addListener('progress', cb);
      return () => void handle.then((h) => h.remove());
    },
  };
}
