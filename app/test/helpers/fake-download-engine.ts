import { CATALOGUE } from '../../src/transcribe/catalogue';
import { DownloadError, type EngineStatus, type LocalEngine, type ModelId, type ModelState } from '../../src/transcribe/types';

/** A stand-in for the plugin's downloads: progress events, resume, cancel, a checksum that can fail. No network. */
export function createFakeDownloadEngine(o: { ready?: ModelId[]; freeBytes?: number; supported?: boolean; reason?: 'abi' | 'api' | 'memory'; network?: 'wifi' | 'mobile' | 'none'; tamper?: ModelId[] } = {}) {
  const states = new Map<ModelId, ModelState>(CATALOGUE.map((m) => [m.id, o.ready?.includes(m.id) ? { state: 'ready' } : { state: 'missing' }]));
  const listeners = new Set<(e: { id: ModelId; bytes: number; total: number }) => void>();
  const cancelled = new Set<ModelId>();
  const calls: { kind: string; id?: ModelId; mobileData?: boolean; resumedFrom?: number }[] = [];
  let freeBytes = o.freeBytes ?? 10_000_000_000;
  let release: (() => void) | null = null;
  let hold: Promise<void> | null = null;

  const engine: LocalEngine & { states: typeof states; calls: typeof calls; pauseNext(): void; resume(): void; setFree(n: number): void; setNetwork(n: 'wifi' | 'mobile' | 'none'): void } = {
    states,
    calls,
    pauseNext() {
      hold = new Promise<void>((r) => (release = r));
    },
    resume() {
      release?.();
      hold = null;
    },
    setFree: (n) => void (freeBytes = n),
    setNetwork: (n) => void (o.network = n),
    status: async (): Promise<EngineStatus> => ({
      supported: o.supported ?? true,
      reason: o.supported === false ? (o.reason ?? 'abi') : undefined,
      freeBytes,
      models: Object.fromEntries([...states]) as EngineStatus['models'],
    }),
    async download(id, { mobileData }) {
      const m = CATALOGUE.find((x) => x.id === id)!;
      const was = states.get(id)!;
      const resumedFrom = was.state === 'paused' ? was.bytes : 0;
      calls.push({ kind: 'download', id, mobileData, resumedFrom });
      cancelled.delete(id);
      if (o.network === 'none' || (o.network === 'mobile' && !mobileData)) {
        states.set(id, { state: 'failed', reason: 'network' });
        throw new DownloadError('network');
      }
      const emit = (bytes: number) => listeners.forEach((l) => l({ id, bytes, total: m.bytes }));
      states.set(id, { state: 'downloading', bytes: resumedFrom, total: m.bytes });
      emit(resumedFrom);
      emit(Math.floor(m.bytes / 2));
      if (hold) await hold;
      if (cancelled.has(id)) {
        states.set(id, { state: 'paused', bytes: Math.floor(m.bytes / 2), total: m.bytes });
        throw new DownloadError('cancelled');
      }
      emit(m.bytes);
      states.set(id, { state: 'verifying' });
      if (o.tamper?.includes(id)) {
        states.set(id, { state: 'failed', reason: 'checksum' }); // the file is deleted, never used
        throw new DownloadError('checksum');
      }
      states.set(id, { state: 'ready' });
    },
    async cancel(id) {
      calls.push({ kind: 'cancel', id });
      cancelled.add(id);
      release?.();
    },
    async remove(id) {
      calls.push({ kind: 'remove', id });
      states.set(id, { state: 'missing' });
    },
    detectLanguage: async () => ({ sv: 0.9, en: 0.05 }),
    transcribe: async () => ({ text: 'x' }),
    onDownloadProgress(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
  };
  return engine;
}
