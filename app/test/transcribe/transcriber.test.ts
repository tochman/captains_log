import { describe, it, expect, vi } from 'vitest';
import { createLocalTranscriber } from '../../src/transcribe/transcriber';
import type { TranscriptionSettings } from '../../src/transcribe/types';
import { createFakeEngine, engineError } from '../helpers/fake-engine';
import { statusWith } from '../helpers/engine-status';

const on: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };
const REC = 'pending-audio/11111111-1111-4111-8111-111111111111.webm';
const make = (opts: Parameters<typeof createFakeEngine>[0] = {}, settings: TranscriptionSettings = on) => {
  const fake = createFakeEngine(opts);
  return { fake, transcriber: createLocalTranscriber({ engine: fake.engine, settings: () => settings }) };
};

describe('transcribing on the phone, with the cloud when that cannot be done (spec 007; V2, V3)', () => {
  it('listens to the start, picks the language, transcribes with that language\'s model, and reports progress', async () => {
    const { fake, transcriber } = make({ language: { sv: 0.95, en: 0.01 }, text: 'Fictional Swedish words.' });
    const progress: number[] = [];
    const out = await transcriber.run(REC, (f) => progress.push(f));
    expect(out).toEqual({ route: 'phone', text: 'Fictional Swedish words.', language: 'sv' });
    expect(fake.calls.filter((c) => c.kind !== 'status')).toEqual([
      { kind: 'detect', model: 'detect-tiny', recording: REC },
      { kind: 'transcribe', model: 'sv-kb-base', language: 'sv', recording: REC },
    ]);
    expect(progress).toEqual([0.5, 1]);
  });

  it('uses the English model for English, and the better Swedish model when it is chosen and ready', async () => {
    const en = make({ language: { sv: 0.01, en: 0.98 } });
    expect(await en.transcriber.run(REC)).toMatchObject({ route: 'phone', language: 'en' });
    expect(en.fake.calls.at(-1)).toMatchObject({ model: 'en-base', language: 'en' });
    const better = make({ status: statusWith({ 'sv-kb-small': { state: 'ready' } }) }, { ...on, betterSwedish: true });
    await better.transcriber.run(REC);
    expect(better.fake.calls.at(-1)).toMatchObject({ model: 'sv-kb-small' });
  });

  it('does not touch the engine at all when the owner chose cloud only', async () => {
    const { fake, transcriber } = make({}, { ...on, localTranscription: 'cloud-only' });
    expect(await transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'cloud-only' });
    expect(fake.calls).toEqual([]);
  });

  it('uses the cloud, saying why, for each way the local path is not available', async () => {
    expect(await make({ status: statusWith({}, { supported: false, reason: 'abi' }) }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'unsupported-device' });
    expect(await make({ status: statusWith({ 'detect-tiny': { state: 'missing' } }) }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'no-model' });
    expect(await make({ language: { sv: 0.02, en: 0.03 } }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'language' });
    expect(await make({ language: { sv: 0.01, en: 0.9 }, status: statusWith({ 'en-base': { state: 'missing' } }) }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'no-model' });
    expect(await createLocalTranscriber({ engine: null, settings: () => on }).run(REC)).toEqual({ route: 'cloud', reason: 'unsupported-device' });
  });

  it('uses the cloud, and does not throw, when the engine fails while listening or transcribing', async () => {
    for (const [error, reason] of [
      [engineError('engine'), 'engine-failed'],
      [engineError('memory'), 'low-memory'],
      [engineError('model'), 'model-damaged'],
      [new Error('something unexpected'), 'engine-failed'],
    ] as const) {
      expect(await make({ detectError: error }).transcriber.run(REC), `detect ${reason}`).toEqual({ route: 'cloud', reason });
      expect(await make({ transcribeError: error }).transcriber.run(REC), `transcribe ${reason}`).toEqual({ route: 'cloud', reason });
    }
    expect(await make({ statusError: new Error('no plugin') }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'engine-failed' });
  });

  it('sends an empty or blank transcript to the cloud, which reports "nothing was heard" in the usual way', async () => {
    expect(await make({ text: '   ' }).transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'empty' });
  });

  it('does not hand a slow transcription to the cloud: it waits for the engine', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const { transcriber } = make({ gate });
    const out = vi.fn();
    void transcriber.run(REC).then(out);
    await new Promise((r) => setTimeout(r, 50));
    expect(out).not.toHaveBeenCalled(); // still working, still the phone's job
    open();
    await vi.waitFor(() => expect(out).toHaveBeenCalledWith(expect.objectContaining({ route: 'phone' })));
  });

  it('works on one recording at a time, in the order they were given (FR-L15)', async () => {
    const { fake, transcriber } = make();
    const order: string[] = [];
    const a = transcriber.run('pending-audio/a.webm').then(() => order.push('a'));
    const b = transcriber.run('pending-audio/b.webm').then(() => order.push('b'));
    await Promise.all([a, b]);
    expect(order).toEqual(['a', 'b']);
    expect(fake.maxRunning()).toBe(1);
    const transcribed = fake.calls.filter((c) => c.kind === 'transcribe').map((c) => c.recording);
    expect(transcribed).toEqual(['pending-audio/a.webm', 'pending-audio/b.webm']);
  });

  it('reads the settings when it runs, not when it was made', async () => {
    let settings = on;
    const fake = createFakeEngine();
    const transcriber = createLocalTranscriber({ engine: fake.engine, settings: () => settings });
    expect((await transcriber.run(REC)).route).toBe('phone');
    settings = { ...on, localTranscription: 'cloud-only' };
    expect(await transcriber.run(REC)).toEqual({ route: 'cloud', reason: 'cloud-only' });
  });

  it('keeps going after one recording failed', async () => {
    const fake = createFakeEngine({ detectError: engineError('engine') });
    const transcriber = createLocalTranscriber({ engine: fake.engine, settings: () => on });
    expect((await transcriber.run(REC)).route).toBe('cloud');
    expect((await transcriber.run(REC)).route).toBe('cloud'); // the chain is not stuck
  });
});
