import { describe, it, expect, vi } from 'vitest';
import { createNativeEngine, type TranscribePlugin } from '../../src/transcribe/native-engine';
import { DownloadError, EngineError } from '../../src/transcribe/types';

function fakePlugin(over: Partial<TranscribePlugin> = {}) {
  const listeners: Record<string, (e: never) => void> = {};
  const plugin: TranscribePlugin = {
    status: vi.fn(async () => ({ supported: true, freeBytes: 5, models: [{ id: 'detect-tiny', state: 'ready', bytes: 1 }, { id: 'sv-kb-base', state: 'downloading', bytes: 10, total: 100 }] })) as never,
    download: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    detectLanguage: vi.fn(async () => ({ sv: 0.9, en: 0.05 })),
    transcribe: vi.fn(async () => ({ text: 'Fictional words.' })),
    addListener: vi.fn(async (event: string, cb: (e: never) => void) => {
      listeners[event] = cb;
      return { remove: async () => void delete listeners[event] };
    }) as never,
    ...over,
  };
  return { plugin, emit: (event: string, e: unknown) => listeners[event]?.(e as never) };
}
const failure = (reason: string) => Object.assign(new Error(reason), { code: reason });

describe('the native plugin as the app\'s engine (contracts/plugin.md)', () => {
  it('has no engine without the plugin, as in a browser', () => {
    expect(createNativeEngine(null)).toBeNull();
  });

  it('turns the plugin\'s status into model states, filling in the models it did not mention as missing', async () => {
    const e = createNativeEngine(fakePlugin().plugin)!;
    const s = await e.status();
    expect(s).toMatchObject({ supported: true, freeBytes: 5 });
    expect(s.models['detect-tiny']).toEqual({ state: 'ready' });
    expect(s.models['sv-kb-base']).toEqual({ state: 'downloading', bytes: 10, total: 100 });
    expect(s.models['en-base']).toEqual({ state: 'missing' });
  });

  it('passes a download on with the owner\'s mobile-data choice, and turns each failure into its reason', async () => {
    const { plugin } = fakePlugin();
    const e = createNativeEngine(plugin)!;
    await e.download('en-base', { mobileData: true });
    expect(plugin.download).toHaveBeenCalledWith({ id: 'en-base', mobileData: true });
    for (const reason of ['space', 'network', 'checksum', 'cancelled'] as const) {
      plugin.download = vi.fn(async () => { throw failure(reason); });
      await expect(e.download('en-base', { mobileData: false })).rejects.toEqual(new DownloadError(reason));
    }
    plugin.download = vi.fn(async () => { throw new Error('something else'); });
    await expect(e.download('en-base', { mobileData: false })).rejects.toMatchObject({ reason: 'unknown' });
  });

  it('asks for the language and the transcript by path, and turns each engine failure into its reason', async () => {
    const { plugin } = fakePlugin();
    const e = createNativeEngine(plugin)!;
    expect(await e.detectLanguage('pending-audio/a.webm', 'detect-tiny')).toEqual({ sv: 0.9, en: 0.05 });
    expect(plugin.detectLanguage).toHaveBeenCalledWith({ path: 'pending-audio/a.webm', model: 'detect-tiny' });
    expect(await e.transcribe('pending-audio/a.webm', 'sv-kb-base', 'sv')).toEqual({ text: 'Fictional words.' });
    expect(plugin.transcribe).toHaveBeenCalledWith({ path: 'pending-audio/a.webm', model: 'sv-kb-base', language: 'sv' });
    for (const reason of ['engine', 'memory', 'model'] as const) {
      plugin.transcribe = vi.fn(async () => { throw failure(reason); });
      await expect(e.transcribe('p', 'sv-kb-base', 'sv')).rejects.toEqual(new EngineError(reason));
    }
    plugin.detectLanguage = vi.fn(async () => { throw new Error('boom'); });
    await expect(e.detectLanguage('p', 'detect-tiny')).rejects.toEqual(new EngineError('engine'));
  });

  it('reports transcription progress while it works, and stops listening afterwards', async () => {
    const { plugin, emit } = fakePlugin();
    plugin.transcribe = vi.fn(async () => {
      emit('transcribing', { fraction: 0.25 });
      emit('transcribing', { fraction: 1 });
      return { text: 'Fictional words.' };
    });
    const e = createNativeEngine(plugin)!;
    const seen: number[] = [];
    await e.transcribe('p', 'sv-kb-base', 'sv', (f) => seen.push(f));
    expect(seen).toEqual([0.25, 1]);
    emit('transcribing', { fraction: 0.5 });
    expect(seen).toEqual([0.25, 1]);
  });

  it('passes download progress on to whoever listens, until they stop', async () => {
    const { plugin, emit } = fakePlugin();
    const e = createNativeEngine(plugin)!;
    const seen: unknown[] = [];
    const off = e.onDownloadProgress((p) => seen.push(p));
    await Promise.resolve();
    emit('progress', { id: 'en-base', bytes: 5, total: 10 });
    off();
    await new Promise((r) => setTimeout(r, 0)); // removing the listener is asynchronous
    emit('progress', { id: 'en-base', bytes: 6, total: 10 });
    expect(seen).toEqual([{ id: 'en-base', bytes: 5, total: 10 }]);
  });
});
