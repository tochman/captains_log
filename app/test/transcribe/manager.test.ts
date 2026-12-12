import { describe, it, expect } from 'vitest';
import { createModelManager } from '../../src/transcribe/manager';
import { createSettingsStore } from '../../src/transcribe/settings';
import { REQUIRED_BYTES } from '../../src/transcribe/catalogue';
import { createFakeDownloadEngine } from '../helpers/fake-download-engine';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const make = (engineOpts: Parameters<typeof createFakeDownloadEngine>[0] = {}, mobileData = false) => {
  const engine = createFakeDownloadEngine(engineOpts);
  const settings = createSettingsStore(mem());
  settings.set({ mobileData });
  const manager = createModelManager({ engine, settings });
  return { engine, settings, manager };
};

describe('managing the speech models (spec 007 FR-L03, FR-L04; V5)', () => {
  it('reads what is installed and what the phone can do', async () => {
    const { manager } = make({ ready: ['detect-tiny'] });
    expect(manager.get().loaded).toBe(false);
    await manager.refresh();
    const s = manager.get();
    expect(s.loaded && s.supported).toBe(true);
    expect(s.models['detect-tiny']).toEqual({ state: 'ready' });
    expect(s.models['sv-kb-base']).toEqual({ state: 'missing' });
  });

  it('downloads the missing default models one at a time, in order, and shows progress', async () => {
    const { manager, engine } = make({ ready: ['sv-kb-base'] });
    await manager.refresh();
    const seen: string[] = [];
    manager.subscribe((s) => {
      for (const [id, m] of Object.entries(s.models)) if (m.state === 'downloading') seen.push(id);
    });
    await manager.downloadDefaults();
    expect(engine.calls.filter((c) => c.kind === 'download').map((c) => c.id)).toEqual(['detect-tiny', 'en-base']); // Swedish was there already
    expect(new Set(seen)).toEqual(new Set(['detect-tiny', 'en-base']));
    expect(Object.values(manager.get().models).filter((m) => m.state === 'ready')).toHaveLength(3);
    expect(manager.get().busy).toBeNull();
    expect(manager.get().error).toBeNull();
  });

  it('reports bytes so far as the file arrives', async () => {
    const { manager } = make();
    await manager.refresh();
    const bytes: number[] = [];
    manager.subscribe((s) => {
      const m = s.models['detect-tiny'];
      if (m.state === 'downloading') bytes.push(m.bytes);
    });
    await manager.downloadModel('detect-tiny');
    expect(bytes.length).toBeGreaterThan(1);
    expect(bytes).toEqual([...bytes].sort((a, b) => a - b));
  });

  it('can be cancelled, keeps what was fetched, and picks up from there rather than starting again', async () => {
    const { manager, engine } = make();
    await manager.refresh();
    engine.pauseNext();
    const run = manager.downloadModel('detect-tiny');
    await new Promise((r) => setTimeout(r, 10));
    await manager.cancel('detect-tiny');
    await run;
    const paused = manager.get().models['detect-tiny'];
    expect(paused.state).toBe('paused');
    expect(manager.get().error).toBeNull(); // cancelling is not a failure
    await manager.downloadModel('detect-tiny');
    expect(engine.calls.filter((c) => c.kind === 'download').at(-1)!.resumedFrom).toBeGreaterThan(0);
    expect(manager.get().models['detect-tiny']).toEqual({ state: 'ready' });
  });

  it('never uses a file that does not match: it is reported, the model is not ready, and the others are left alone', async () => {
    const { manager } = make({ tamper: ['sv-kb-base'] });
    await manager.refresh();
    await manager.downloadDefaults();
    const s = manager.get();
    expect(s.models['sv-kb-base']).toEqual({ state: 'failed', reason: 'checksum' });
    expect(s.error).toEqual({ id: 'sv-kb-base', kind: 'checksum' });
    expect(s.models['detect-tiny']).toEqual({ state: 'ready' });
  });

  it('does not start when there is not enough free space, and says how much is needed', async () => {
    const { manager, engine } = make({ freeBytes: 100_000_000 });
    await manager.refresh();
    await manager.downloadDefaults();
    expect(engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
    const err = manager.get().error!;
    expect(err.kind).toBe('space');
    expect(err.neededBytes).toBeGreaterThanOrEqual(REQUIRED_BYTES);
  });

  it('downloads only over Wi-Fi unless the owner allowed mobile data, and passes that choice on', async () => {
    const wifiOnly = make({ network: 'mobile' }, false);
    await wifiOnly.manager.refresh();
    await wifiOnly.manager.downloadModel('detect-tiny');
    expect(wifiOnly.engine.calls.find((c) => c.kind === 'download')!.mobileData).toBe(false);
    expect(wifiOnly.manager.get().error).toEqual({ id: 'detect-tiny', kind: 'network' });

    const allowed = make({ network: 'mobile' }, true);
    await allowed.manager.refresh();
    await allowed.manager.downloadModel('detect-tiny');
    expect(allowed.engine.calls.find((c) => c.kind === 'download')!.mobileData).toBe(true);
    expect(allowed.manager.get().models['detect-tiny']).toEqual({ state: 'ready' });
  });

  it('removes a model and says it is missing again', async () => {
    const { manager, engine } = make({ ready: ['sv-kb-base'] });
    await manager.refresh();
    await manager.remove('sv-kb-base');
    expect(engine.calls).toContainEqual({ kind: 'remove', id: 'sv-kb-base' });
    expect(manager.get().models['sv-kb-base']).toEqual({ state: 'missing' });
  });

  it('refuses to download on a phone that cannot run the engine, and says why', async () => {
    const { manager, engine } = make({ supported: false });
    await manager.refresh();
    const s = manager.get();
    expect(s.loaded && s.supported).toBe(false);
    await manager.downloadDefaults();
    expect(engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
  });

  it('has no engine at all in a browser: nothing to manage, and no error', async () => {
    const manager = createModelManager({ engine: null, settings: createSettingsStore(mem()) });
    await manager.refresh();
    const s = manager.get();
    expect(s.loaded && s.supported).toBe(false);
    await expect(manager.downloadDefaults()).resolves.toBeUndefined();
  });

  it('remembers progress across a restart: a new manager reads the state the plugin kept', async () => {
    const { manager, engine } = make();
    await manager.refresh();
    engine.pauseNext();
    const run = manager.downloadModel('en-base');
    await new Promise((r) => setTimeout(r, 10));
    await manager.cancel('en-base');
    await run;
    const again = createModelManager({ engine, settings: createSettingsStore(mem()) });
    await again.refresh();
    expect(again.get().models['en-base'].state).toBe('paused');
  });

  it('does one download at a time: a second request waits for the first', async () => {
    const { manager, engine } = make();
    await manager.refresh();
    await Promise.all([manager.downloadModel('detect-tiny'), manager.downloadModel('en-base')]);
    const order = engine.calls.filter((c) => c.kind === 'download').map((c) => c.id);
    expect(order).toEqual(['detect-tiny', 'en-base']);
  });
});
