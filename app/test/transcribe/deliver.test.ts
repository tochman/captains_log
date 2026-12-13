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
    deleteTranscript: vi.fn(async (id: string) => void kept.delete(id)),
    isQueued: vi.fn(async () => true),
  };
  const reasons = { set: vi.fn() };
  const deliver = createDeliverer({ api: api as never, local, reasons, transcriber: createLocalTranscriber({ engine: fake.engine, settings: () => settings }), recordingPath: (id) => `pending-audio/${id}.webm` });
  return { fake, api, local, kept, deliver, reasons };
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

  it('falls back to the cloud, and forgets the text, when the server refuses the transcript for good (convergence: a 404 from an older server, a 400 for text that is too long)', async () => {
    for (const status of [400, 404, 405, 413, 422]) {
      const s = setup({ text: 'Fictional words.' });
      s.api.uploadTranscript.mockRejectedValueOnce(new ApiError('VALIDATION', 'NONE', status, 'The request was not valid.'));
      expect(await s.deliver(ID, audio), String(status)).toEqual({ via: 'cloud', reason: 'server-refused' });
      expect(s.api.uploadAudio).toHaveBeenCalledWith(ID, audio);
      expect(s.local.deleteTranscript).toHaveBeenCalledWith(ID); // not sent again for ever
      expect(s.kept.has(ID)).toBe(false);
      expect(s.local.markReceived).toHaveBeenCalledWith(ID);
    }
  });

  it('keeps the text and tries again later when the server only cannot be reached right now (no connection, a server error)', async () => {
    for (const e of [new ApiError('NETWORK', 'RETRY', 0, 'No connection.'), new ApiError('UNKNOWN', 'RETRY', 503, 'Try again.'), new ApiError('UNKNOWN', 'RETRY', 500, 'Try again.')]) {
      const s = setup({ text: 'Fictional words.' });
      s.api.uploadTranscript.mockRejectedValueOnce(e);
      await expect(s.deliver(ID, audio)).rejects.toBe(e);
      expect(s.kept.get(ID)).toEqual({ text: 'Fictional words.', language: 'sv' });
      expect(s.api.uploadAudio).not.toHaveBeenCalled();
    }
  });

  it('does not save or send anything for a recording that was discarded while the phone worked on it (FR-L11)', async () => {
    const s = setup({ text: 'Fictional words.' });
    s.local.isQueued.mockResolvedValue(false);
    expect(await s.deliver(ID, audio)).toEqual({ via: 'discarded' });
    expect(s.local.saveTranscript).not.toHaveBeenCalled();
    expect(s.api.uploadTranscript).not.toHaveBeenCalled();
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
    const c = setup({}, { ...on, localTranscription: 'cloud-only' });
    c.local.isQueued.mockResolvedValue(false);
    expect(await c.deliver(ID, audio)).toEqual({ via: 'discarded' });
    expect(c.api.uploadAudio).not.toHaveBeenCalled();
  });

  it('does not send a kept transcript for a recording that was discarded meanwhile, and forgets it', async () => {
    const s = setup();
    s.kept.set(ID, { text: 'Fictional words.', language: 'sv' });
    s.local.isQueued.mockResolvedValue(false);
    expect(await s.deliver(ID, audio)).toEqual({ via: 'discarded' });
    expect(s.api.uploadTranscript).not.toHaveBeenCalled();
    expect(s.local.deleteTranscript).toHaveBeenCalledWith(ID);
  });

  it('remembers why the cloud was used, so every screen that shows the entry can say so (FR-L08)', async () => {
    const s = setup({ detectError: engineError('memory') });
    await s.deliver(ID, audio);
    expect(s.reasons.set).toHaveBeenCalledWith(ID, 'low-memory');
    const t = setup({ text: 'Fictional words.' });
    await t.deliver(ID, audio);
    expect(t.reasons.set).not.toHaveBeenCalled(); // the phone did it: nothing to explain
  });
});

