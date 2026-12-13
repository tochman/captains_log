import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { ApiError } from '../../src/api/client';
import { createDeliverer } from '../../src/transcribe/deliver';
import { createLocalTranscriber } from '../../src/transcribe/transcriber';
import type { TranscriptionSettings } from '../../src/transcribe/types';
import { createFakeEngine, engineError } from '../helpers/fake-engine';

const ID = '11111111-1111-4111-8111-111111111111';
const on: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };
const item = (stage: string, transcribedBy: 'PHONE' | 'CLOUD') => ({ id: ID, stage, lastFailure: null, action: 'NONE', transcribedBy });

// Every request the app makes, so "no audio left the phone" is checked against what was really sent.
function setup(engine: Parameters<typeof createFakeEngine>[0] = {}, settings = on, over: { uploadTranscript?: ReturnType<typeof vi.fn> } = {}) {
  const sent: string[] = [];
  let by: 'PHONE' | 'CLOUD' = 'CLOUD';
  const api = {
    uploadAudio: vi.fn(async () => (sent.push('audio'), (by = 'CLOUD'), item('AWAITING_TRANSCRIPTION', 'CLOUD'))),
    uploadTranscript: over.uploadTranscript ?? vi.fn(async () => (sent.push('transcript'), (by = 'PHONE'), item('AWAITING_COMPOSITION', 'PHONE'))),
    getItem: vi.fn(async () => item('READY_FOR_REVIEW', by)),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'Fictional original words.', composed: 'Fictional composed words.', uncertainSpans: [], transcribedBy: by })),
    approve: vi.fn(),
    discard: vi.fn(),
  };
  const kept = new Map<string, { text: string; language: 'sv' | 'en' }>();
  const local = {
    saveLocal: vi.fn(async () => {}),
    holdLocal: vi.fn(async () => {}),
    deleteLocal: vi.fn(async () => {}),
    markReceived: vi.fn(async (id: string) => void kept.delete(id)),
    loadLocal: vi.fn(async () => new Blob(['fictional audio'], { type: 'audio/webm' }) as Blob | null),
  };
  const fake = createFakeEngine(engine);
  const deliver = createDeliverer({
    api: api as never,
    local: { markReceived: local.markReceived, saveTranscript: async (id, t) => void kept.set(id, t), loadTranscript: async (id) => kept.get(id) ?? null, deleteTranscript: async (id) => void kept.delete(id), isQueued: async () => true },
    transcriber: createLocalTranscriber({ engine: fake.engine, settings: () => settings }),
    recordingPath: (id) => `pending-audio/${id}.webm`,
  });
  const recorder = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 3 })),
    state: () => 'idle' as const,
    level: () => 0,
    on: () => {},
  };
  const view = render(<JournalFlow api={api as never} recorder={recorder as never} local={local as never} deliver={deliver} pollMs={0} />);
  return { api, local, fake, sent, view, kept };
}
const submit = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
  await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
  await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
};

describe('record, transcribe on the phone, review (spec 007; V2, V3, V4)', () => {
  it('transcribes on the phone, sends only the text, and the review says so and keeps the original transcription', async () => {
    const { api, sent, fake } = setup({ text: 'Fictional original words.' });
    await submit();
    expect(await screen.findByText('Transcribed on this device')).toBeInTheDocument();
    expect(sent).toEqual(['transcript']); // not one byte of audio was uploaded
    expect(api.uploadAudio).not.toHaveBeenCalled();
    expect(api.uploadTranscript).toHaveBeenCalledWith(ID, 'Fictional original words.', 'sv');
    expect(fake.calls.find((c) => c.kind === 'transcribe')!.recording).toBe(`pending-audio/${ID}.webm`);
    expect(screen.getByRole('textbox', { name: 'Journal draft (editable)' })).toHaveValue('Fictional composed words.');
    expect(screen.getByText('Fictional original words.')).toBeInTheDocument();
    expect(screen.queryByText(/the cloud did/i)).toBeNull();
  });

  it('says in words that it is transcribing on this device, with its progress, as its own step', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const { view } = setup({ gate });
    await submit();
    expect(await screen.findByRole('status')).toHaveTextContent('Transcribing on this device');
    expect(screen.queryByText(/composing/i)).toBeNull();
    expect((await axe(view.container)).violations).toEqual([]);
    open();
    await screen.findByText('Transcribed on this device');
  });

  it('shows progress while it transcribes', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const fake = createFakeEngine({});
    const original = fake.engine.transcribe;
    fake.engine.transcribe = async (rec, m, l, onProgress) => {
      onProgress?.(0.4);
      await hold;
      return original(rec, m, l, onProgress);
    };
    // Rebuild the flow with this engine.
    const api = { uploadAudio: vi.fn(), uploadTranscript: vi.fn(async () => item('AWAITING_COMPOSITION', 'PHONE')), getItem: vi.fn(async () => item('READY_FOR_REVIEW', 'PHONE')), getReview: vi.fn(async () => ({ id: ID, transcript: 't', composed: 'c', uncertainSpans: [], transcribedBy: 'PHONE' })), approve: vi.fn(), discard: vi.fn() };
    const local = { saveLocal: vi.fn(), holdLocal: vi.fn(), deleteLocal: vi.fn(), markReceived: vi.fn(), loadLocal: vi.fn(async () => null) };
    const deliver = createDeliverer({ api: api as never, local: { markReceived: local.markReceived as never, saveTranscript: async () => {}, loadTranscript: async () => null, deleteTranscript: async () => {}, isQueued: async () => true }, transcriber: createLocalTranscriber({ engine: fake.engine, settings: () => on }), recordingPath: (id) => id });
    const recorder = { start: vi.fn(), stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a']), seconds: 1 })), state: () => 'idle' as const, level: () => 0, on: () => {} };
    render(<JournalFlow api={api as never} recorder={recorder as never} local={local as never} deliver={deliver} pollMs={0} />);
    await submit();
    const bar = await screen.findByRole('progressbar', { name: /transcribing/i });
    await waitFor(() => expect(bar).toHaveAttribute('value', '40'));
    release();
    await screen.findByText('Transcribed on this device');
  });

  it('does not hand a slow transcription to the cloud: it waits, and no audio is uploaded meanwhile', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const { api } = setup({ gate });
    await submit();
    await screen.findByText('Transcribing on this device');
    await new Promise((r) => setTimeout(r, 80));
    expect(api.uploadAudio).not.toHaveBeenCalled();
    open();
    await screen.findByText('Transcribed on this device');
  });

  it('falls back to the cloud when the engine stops, says so, and does not crash', async () => {
    const { api, sent } = setup({ detectError: engineError('engine') });
    await submit();
    expect(await screen.findByText('Transcribed in the cloud')).toBeInTheDocument();
    expect(screen.getByText(/speech engine on this device stopped, so the cloud transcribed it/i)).toBeInTheDocument();
    expect(sent).toEqual(['audio']);
    expect(api.uploadTranscript).not.toHaveBeenCalled();
  });

  it('gives each failure its own plain reason, none of them with any journal text', async () => {
    const cases: [Parameters<typeof createFakeEngine>[0], RegExp][] = [
      [{ detectError: engineError('memory') }, /ran low on memory/i],
      [{ detectError: engineError('model') }, /speech model on this device could not be used/i],
      [{ language: { sv: 0.01, en: 0.02 } }, /language this device does not handle/i],
    ];
    for (const [engine, reason] of cases) {
      const { view } = setup(engine);
      await submit();
      expect(await screen.findByText(reason)).toBeInTheDocument();
      expect(screen.getByText('Transcribed in the cloud')).toBeInTheDocument();
      view.unmount();
    }
  });

  it('labels the cloud without a complaint when the owner chose cloud only', async () => {
    const { fake, sent } = setup({}, { ...on, localTranscription: 'cloud-only' });
    await submit();
    expect(await screen.findByText('Transcribed in the cloud')).toBeInTheDocument();
    expect(screen.queryByText(/so the cloud/i)).toBeNull();
    expect(fake.calls).toEqual([]);
    expect(sent).toEqual(['audio']);
  });

  it('says it is waiting for the connection when the text could not be sent, keeps the recording queued, and sends the same text next time without transcribing again', async () => {
    const uploadTranscript = vi.fn().mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.')).mockResolvedValue(item('AWAITING_COMPOSITION', 'PHONE'));
    const { local, fake } = setup({ text: 'Fictional words.' }, on, { uploadTranscript });
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection. Check your network and try again.');
    expect(local.markReceived).not.toHaveBeenCalled();
    expect(local.deleteLocal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(fake.calls.filter((c) => c.kind === 'transcribe')).toHaveLength(1);
    expect(uploadTranscript).toHaveBeenLastCalledWith(ID, 'Fictional words.', 'sv');
  });

  it('ignores a double tap on submit: one transcription, one upload', async () => {
    const { api, fake } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Submit for transcription' }));
    await screen.findByText('Transcribed on this device');
    expect(api.uploadTranscript).toHaveBeenCalledOnce();
    expect(fake.calls.filter((c) => c.kind === 'transcribe')).toHaveLength(1);
  });
});
