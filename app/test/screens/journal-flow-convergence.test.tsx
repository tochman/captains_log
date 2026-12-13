import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JournalFlow } from '../../src/screens/JournalFlow';
import type { Delivery, Step } from '../../src/transcribe/deliver';
import type { CloudReason } from '../../src/transcribe/types';

const ID = '11111111-1111-4111-8111-111111111111';
const status = (stage: string) => ({ id: ID, stage, lastFailure: null, action: 'NONE', transcribedBy: 'CLOUD' });

function setup(o: { deliver?: (id: string, a: Blob, onStep?: (s: Step) => void) => Promise<Delivery>; cloudReasons?: { get: (id: string) => CloudReason | undefined; clear: (id: string) => void }; resume?: boolean } = {}) {
  const api = {
    uploadAudio: vi.fn(),
    getItem: vi.fn(async () => status('READY_FOR_REVIEW')),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'fictional words', composed: 'Fictional words.', uncertainSpans: [], transcribedBy: 'CLOUD' })),
    approve: vi.fn(async () => status('AWAITING_SAVE')),
    discard: vi.fn(async () => {}),
  };
  const local = { saveLocal: vi.fn(), holdLocal: vi.fn(), deleteLocal: vi.fn(async () => {}), markReceived: vi.fn(), loadLocal: vi.fn(async () => null) };
  const recorder = { start: vi.fn(), stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 3 })), state: () => 'idle' as const, level: () => 0, on: () => {} };
  const view = render(<JournalFlow api={api as never} recorder={recorder as never} local={local as never} deliver={o.deliver} cloudReasons={o.cloudReasons} resumeId={o.resume ? ID : undefined} pollMs={0} />);
  return { api, local, view };
}
const submit = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
  await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
  await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
};

describe('the flow, after convergence of spec 007', () => {
  it('says "Sending to the server" while the text or the recording is on its way, not "Transcribing and composing"', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    setup({ deliver: async (_id, _a, onStep) => (onStep?.({ name: 'uploading' }), await gate, { via: 'phone' }) });
    await submit();
    expect(await screen.findByRole('status')).toHaveTextContent('Sending to the server');
    expect(screen.queryByText(/transcribing and composing/i)).toBeNull();
    open();
    await screen.findByText('Ready for review');
  });

  it('goes back to the start, with no review and no error, for a recording that was discarded while it was being worked on', async () => {
    const { api } = setup({ deliver: async () => ({ via: 'discarded' }) });
    await submit();
    expect(await screen.findByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.getReview).not.toHaveBeenCalled();
  });

  it('says why the cloud was used when the server refused the text from the phone', async () => {
    setup({ deliver: async () => ({ via: 'cloud', reason: 'server-refused' }) });
    await submit();
    expect(await screen.findByText(/server could not take the text from this device, so the cloud transcribed it/i)).toBeInTheDocument();
  });

  it('says why the cloud was used also when the entry is opened from another screen, from what was remembered, and forgets it once the entry is discarded', async () => {
    const reasons = new Map<string, CloudReason>([[ID, 'low-memory']]);
    const cloudReasons = { get: (id: string) => reasons.get(id), clear: vi.fn((id: string) => void reasons.delete(id)) };
    const { api } = setup({ cloudReasons, resume: true });
    expect(await screen.findByText(/ran low on memory, so the cloud transcribed it/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /discard/i }));
    await userEvent.click(screen.getByRole('button', { name: /delete permanently/i }));
    await vi.waitFor(() => expect(api.discard).toHaveBeenCalled());
    expect(cloudReasons.clear).toHaveBeenCalledWith(ID);
  });
});
