import { CATALOGUE, REQUIRED, model } from './catalogue';
import type { SettingsStore } from './settings';
import { DownloadError, type DownloadFailure, type EngineStatus, type LocalEngine, type ModelId, type ModelState } from './types';

/** Room to leave free after a download, so the phone is not filled to the last byte. */
export const SPACE_MARGIN = 50_000_000;

export interface ManagerState {
  /** False until the phone has been asked once. */
  loaded: boolean;
  supported: boolean;
  unsupportedReason?: EngineStatus['reason'];
  freeBytes: number;
  models: Record<ModelId, ModelState>;
  /** The model being downloaded now. */
  busy: ModelId | null;
  error: { id?: ModelId; kind: DownloadFailure; neededBytes?: number } | null;
}

const missing = (): Record<ModelId, ModelState> => Object.fromEntries(CATALOGUE.map((m) => [m.id, { state: 'missing' } as ModelState])) as Record<ModelId, ModelState>;
const empty = (): ManagerState => ({ loaded: false, supported: false, freeBytes: 0, models: missing(), busy: null, error: null });

/**
 * The speech models on this device (spec 007 FR-L03, FR-L04): what is installed, downloading with
 * progress, cancelled and resumable, checked, removed. The plugin does the fetching and checking
 * (contracts/plugin.md); this keeps the state the Settings screen shows and the order and rules around it:
 * one download at a time, space checked first, Wi-Fi unless the owner allowed mobile data.
 */
export function createModelManager(d: { engine: LocalEngine | null; settings: SettingsStore }) {
  let state = empty();
  const listeners = new Set<(s: ManagerState) => void>();
  const set = (patch: Partial<ManagerState>) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l(state));
  };
  const setModel = (id: ModelId, m: ModelState) => set({ models: { ...state.models, [id]: m } });

  d.engine?.onDownloadProgress(({ id, bytes, total }) => setModel(id, { state: 'downloading', bytes, total }));

  async function refresh() {
    if (!d.engine) return set({ ...empty(), loaded: true });
    try {
      const s = await d.engine.status();
      set({ loaded: true, supported: s.supported, unsupportedReason: s.reason, freeBytes: s.freeBytes, models: s.models });
    } catch {
      set({ ...empty(), loaded: true });
    }
  }

  const bytesLeft = (id: ModelId) => {
    const m = state.models[id];
    return model(id).bytes - (m.state === 'paused' ? m.bytes : 0);
  };

  /** Starts nothing without the room for it (FR-L04); says how much is needed. */
  function enoughSpace(ids: ModelId[]): boolean {
    const needed = ids.reduce((n, id) => n + bytesLeft(id), 0) + SPACE_MARGIN;
    if (state.freeBytes >= needed) return true;
    set({ error: { kind: 'space', neededBytes: needed } });
    return false;
  }

  async function fetchOne(id: ModelId): Promise<'ok' | 'checksum' | 'stop'> {
    set({ busy: id });
    try {
      await d.engine!.download(id, { mobileData: d.settings.get().mobileData });
      return 'ok';
    } catch (e) {
      const reason: DownloadFailure = e instanceof DownloadError ? e.reason : 'unknown';
      if (reason === 'cancelled') return 'stop'; // the owner's choice, not a failure
      set({ error: { id, kind: reason } });
      return reason === 'checksum' ? 'checksum' : 'stop';
    } finally {
      await refresh();
      set({ busy: null });
    }
  }

  let tail: Promise<unknown> = Promise.resolve();
  const queued = <T>(work: () => Promise<T>) => {
    const run = tail.then(work);
    tail = run.catch(() => {});
    return run;
  };

  async function downloadIds(ids: ModelId[]) {
    if (!d.engine) return;
    await refresh();
    if (!state.supported || !ids.length) return;
    set({ error: null });
    if (!enoughSpace(ids)) return;
    for (const id of ids) {
      const outcome = await fetchOne(id);
      if (outcome === 'stop') return;
    }
  }

  const notReady = (ids: ModelId[]) => ids.filter((id) => state.models[id].state !== 'ready');

  return {
    get: () => state,
    subscribe(cb: (s: ManagerState) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    refresh,
    /** The three models the app needs: language detection, Swedish and English. Those already there are skipped. */
    downloadDefaults: () => queued(async () => (await refresh(), downloadIds(notReady(REQUIRED.map((m) => m.id))))),
    downloadModel: (id: ModelId) => queued(async () => (await refresh(), downloadIds(notReady([id])))),
    async cancel(id: ModelId) {
      await d.engine?.cancel(id);
    },
    async remove(id: ModelId) {
      if (!d.engine) return;
      await d.engine.remove(id);
      await refresh();
    },
  };
}

export type ModelManager = ReturnType<typeof createModelManager>;
