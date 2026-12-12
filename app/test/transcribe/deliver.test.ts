import { describe, it, expect, vi } from 'vitest';
import { createDeliverer, type Step } from '../../src/transcribe/deliver';
import { createLocalTranscriber } from '../../src/transcribe/transcriber';
import type { TranscriptionSettings } from '../../src/transcribe/types';
import { ApiError } from '../../src/api/client';
import { createFakeEngine, engineError } from '../helpers/fake-engine';

const ID = '11111111-1111-4111-8111-111111111111';
const audio = new Blob(['fictional audio'], { type: 'audio/webm' });
const on: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };
const status = { id: ID, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE', transcribedBy: 'PHONE' } as const;

function setup(engineOpts: Parameters<typeof createFakeEngine>[0] = {}, settings = on) {
  const fake = createFakeEngine(engineOpts);
  const kept = new Map<string, { text: string; language: 'sv' | 'en' }>();
  const api = { uploadAudio: vi.fn(async () => ({ ...status, stage: 'AWAITING_TRANSCRIPTION', transcribedBy: 'CLOUD' })), uploadTranscript: vi.fn(async () => status) };
  const local = {
    markReceived: vi.fn(async (id: string) => void kept.delete(id)),
    saveTranscript: vi.fn(async (id: string, t: { text: string; language: 'sv' | 'en' }) => void kept.set(id, t)),
    loadTranscript: vi.fn(async (id: string) => kept.get(id) ?? null),
  };
  const deliver = createDeliverer({ api: api as never, local, transcriber: createLocalTranscriber({ engine: fake.engine, settings: () => settings }), recordingPath: (id) => `pending-audio/${id}.webm` });
  return { fake, api, local, kept, deliver };
}

describe('delivering a recording: the phone first, the cloud when it cannot (spec 007; V2, V3, V4)', () => {
  it('transcribes on the phone and sends only the text: the audio is never uploaded', async () => {
    const s = setup({ text: 'Fictional Swedish dictation.' });
    const steps: Step[] = [];
    expect(await s.deliver(ID, audio, (step) => steps.push(step))).toEqual({ via: 'phone' });
    expect(s.api.uploadTranscript).toHaveBeenCalledWith(ID, 'Fictional Swedish dictation.', 'sv');
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
    expect(s.local.markReceived).toHaveBeenCalledWith(ID);
    expect(s.fake.calls.find((c) => c.kind === 'transcribe')!.recording).toBe(`pending-audio/${ID}.webm`);
    expect(steps.map((x) => x.name)).toEqual(['transcribing', 'transcribing', 'transcribing', 'uploading']);
    expect(steps.filter((x) => x.name === 'transcribing').map((x) => (x as { fraction?: number }).fraction)).toEqual([undefined, 0.5, 1]);
  });

  it('uploads the recording to the cloud, saying why, when the phone cannot do it', async () => {
    for (const [opts, settings, reason] of [
      [{ detectError: engineError('engine') }, on, 'engine-failed'],
      [{ detectError: engineError('memory') }, on, 'low-memory'],
      [{ language: { sv: 0.01, en: 0.01 } }, on, 'language'],
      [{}, { ...on, localTranscription: 'cloud-only' as const }, 'cloud-only'],
    ] as const) {
      const s = setup(opts, settings);
      expect(await s.deliver(ID, audio)).toEqual({ via: 'cloud', reason });
      expect(s.api.uploadAudio).toHaveBeenCalledWith(ID, audio);
      expect(s.api.uploadTranscript).not.toHaveBeenCalled();
      expect(s.local.markReceived).toHaveBeenCalledWith(ID);
    }
  });

  it('keeps the transcript until the server has it, so a failed upload does not mean transcribing again', async () => {
    const s = setup({ text: 'Fictional words.' });
    s.api.uploadTranscript.mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection.'));
    await expect(s.deliver(ID, audio)).rejects.toMatchObject({ code: 'NETWORK' });
    expect(s.kept.get(ID)).toEqual({ text: 'Fictional words.', language: 'sv' });
    expect(s.local.markReceived).not.toHaveBeenCalled();

    const before = s.fake.calls.filter((c) => c.kind === 'transcribe').length;
    expect(await s.deliver(ID, audio)).toEqual({ via: 'phone' });
    expect(s.fake.calls.filter((c) => c.kind === 'transcribe')).toHaveLength(before); // not transcribed again
    expect(s.api.uploadTranscript).toHaveBeenLastCalledWith(ID, 'Fictional words.', 'sv');
    expect(s.local.markReceived).toHaveBeenCalledWith(ID);
  });

  it('lets a failed audio upload propagate, as before, for the queue to retry', async () => {
    const s = setup({}, { ...on, localTranscription: 'cloud-only' });
    s.api.uploadAudio.mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection.'));
    await expect(s.deliver(ID, audio)).rejects.toMatchObject({ code: 'NETWORK' });
    expect(s.local.markReceived).not.toHaveBeenCalled();
  });

  it('treats "this entry already started from a recording" as done: the server has it', async () => {
    const s = setup();
    s.api.uploadTranscript.mockRejectedValueOnce(new ApiError('CONFLICT', 'NONE', 409, 'This entry already started from a recording.'));
    expect(await s.deliver(ID, audio)).toEqual({ via: 'cloud', reason: undefined });
    expect(s.local.markReceived).toHaveBeenCalledWith(ID);
  });

  it('sends a recording with nothing in it to the cloud, which answers "nothing was heard" as it always did', async () => {
    const s = setup({ text: '  ' });
    expect(await s.deliver(ID, audio)).toEqual({ via: 'cloud', reason: 'empty' });
    expect(s.api.uploadAudio).toHaveBeenCalled();
  });

  it('does one delivery at a time per recording: a second call shares the first', async () => {
    const s = setup();
    const [a, b] = await Promise.all([s.deliver(ID, audio), s.deliver(ID, audio)]);
    expect(a).toEqual(b);
    expect(s.fake.calls.filter((c) => c.kind === 'transcribe')).toHaveLength(1);
    expect(s.api.uploadTranscript).toHaveBeenCalledTimes(1);
  });

  it('can deliver the same recording again after it finished or failed', async () => {
    const s = setup({}, { ...on, localTranscription: 'cloud-only' });
    s.api.uploadAudio.mockRejectedValueOnce(new Error('x'));
    await expect(s.deliver(ID, audio)).rejects.toThrow();
    await expect(s.deliver(ID, audio)).resolves.toMatchObject({ via: 'cloud' });
  });
});
