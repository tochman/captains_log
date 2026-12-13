import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OnPhone } from '../../src/screens/OnPhone';
import { ApiError } from '../../src/api/client';

const HELD = '11111111-1111-4111-8111-111111111111';
const QUEUED = '22222222-2222-4222-8222-222222222222';
const blob = new Blob(['fictional audio'], { type: 'audio/webm' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});

function setup(over: { held?: string[]; queued?: string[]; upload?: () => Promise<unknown>; load?: () => Promise<Blob | null> } = {}) {
  const calls: string[] = [];
  const local = {
    loadLocal: vi.fn(over.load ?? (async () => blob)),
    saveLocal: vi.fn(async () => void calls.push('saveLocal')),
    deleteLocal: vi.fn(async () => {}),
    markReceived: vi.fn(async () => void calls.push('markReceived')),
  };
  const api = { uploadAudio: vi.fn(async () => (calls.push('upload'), over.upload ? over.upload() : undefined)) };
  const onUploaded = vi.fn();
  const onChanged = vi.fn();
  const view = render(<OnPhone held={over.held ?? [HELD]} queued={over.queued ?? [QUEUED]} local={local} api={api as never} onUploaded={onUploaded} onChanged={onChanged} />);
  return { local, api, onUploaded, onChanged, calls, ...view };
}
const row = (id: string) => screen.getByRole('listitem', { name: new RegExp(id.slice(0, 8)) });

describe('recordings on this device (FR-012a, FR-038, FR-039, T143)', () => {
  it('shows nothing when there are none', () => {
    const { container } = setup({ held: [], queued: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it('says in words what each one is waiting for, with the action that fits', () => {
    setup();
    expect(within(row(HELD)).getByText('Not yet submitted')).toBeInTheDocument();
    expect(within(row(HELD)).getByRole('button', { name: 'Submit for transcription' })).toBeInTheDocument();
    expect(within(row(QUEUED)).getByText('Waiting to upload')).toBeInTheDocument();
    expect(within(row(QUEUED)).getByRole('button', { name: 'Upload again' })).toBeInTheDocument();
    for (const id of [HELD, QUEUED]) expect(within(row(id)).getByRole('button', { name: 'Play recording' })).toBeInTheDocument();
  });

  it('plays a recording from the phone only when asked', async () => {
    const s = setup();
    expect(s.local.loadLocal).not.toHaveBeenCalled();
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Play recording' }));
    expect(s.local.loadLocal).toHaveBeenCalledWith(HELD);
  });

  it('submits a held recording: into the upload queue, up to the server, marked received, then opened for review', async () => {
    const s = setup();
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Submit for transcription' }));
    await waitFor(() => expect(s.onUploaded).toHaveBeenCalledWith(HELD, 'held'));
    expect(s.calls).toEqual(['saveLocal', 'upload', 'markReceived']);
    expect(s.api.uploadAudio).toHaveBeenCalledWith(HELD, blob);
    expect(s.onChanged).toHaveBeenCalled();
  });

  it('uploads a queued recording again without re-recording, and does not queue it twice', async () => {
    const s = setup();
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    await waitFor(() => expect(s.onUploaded).toHaveBeenCalledWith(QUEUED, 'queued'));
    expect(s.calls).toEqual(['upload', 'markReceived']); // already in the queue: no saveLocal
  });

  it('keeps the recording and says so plainly when the upload fails', async () => {
    const s = setup({ upload: async () => Promise.reject(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.')) });
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(s.local.markReceived).not.toHaveBeenCalled();
    expect(s.local.deleteLocal).not.toHaveBeenCalled();
    expect(s.onUploaded).not.toHaveBeenCalled();
  });

  it('says when a recording is no longer on the phone', async () => {
    const s = setup({ load: async () => null });
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer on this device');
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
  });

  it('discards only after the owner confirms what will be deleted', async () => {
    const s = setup();
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Discard…' }));
    const confirm = within(row(HELD)).getByRole('group', { name: 'Confirm discard' });
    expect(confirm).toHaveTextContent('permanently deletes the recording on this device');
    expect(s.local.deleteLocal).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(within(row(HELD)).queryByRole('group', { name: 'Confirm discard' })).toBeNull();

    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Discard…' }));
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(s.local.deleteLocal).toHaveBeenCalledWith(HELD));
    expect(s.onChanged).toHaveBeenCalled();
  });
});

describe('recordings on this device go through the same road as the Record screen (spec 007)', () => {
  function withDeliver(deliver: (id: string, audio: Blob) => Promise<unknown>, over: { held?: string[]; queued?: string[] } = {}) {
    const calls: string[] = [];
    const local = {
      loadLocal: vi.fn(async () => blob),
      saveLocal: vi.fn(async () => void calls.push('saveLocal')),
      deleteLocal: vi.fn(async () => {}),
      markReceived: vi.fn(async () => void calls.push('markReceived')),
    };
    const api = { uploadAudio: vi.fn() };
    const d = vi.fn(async (id: string, audio: Blob) => (calls.push('deliver'), deliver(id, audio)));
    const onUploaded = vi.fn();
    render(<OnPhone held={over.held ?? [HELD]} queued={over.queued ?? [QUEUED]} local={local} api={api as never} deliver={d as never} onUploaded={onUploaded} onChanged={vi.fn()} />);
    return { local, api, d, calls, onUploaded };
  }

  it('delivers a submitted held recording (the phone first, the cloud if it cannot) instead of uploading it', async () => {
    const s = withDeliver(async () => ({ via: 'phone' }));
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Submit for transcription' }));
    await waitFor(() => expect(s.onUploaded).toHaveBeenCalledWith(HELD, 'held'));
    expect(s.calls).toEqual(['saveLocal', 'deliver']); // delivery marks it received itself
    expect(s.d).toHaveBeenCalledWith(HELD, blob, expect.any(Function));
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
  });

  it('delivers a queued recording again, so a recording that was waiting to be transcribed carries on after a restart', async () => {
    const s = withDeliver(async () => ({ via: 'phone' }));
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    await waitFor(() => expect(s.onUploaded).toHaveBeenCalledWith(QUEUED, 'queued'));
    expect(s.calls).toEqual(['deliver']);
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
  });

  it('says so in plain words when delivery fails, and keeps the recording', async () => {
    const s = withDeliver(async () => {
      throw new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.');
    });
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection. Check your network and try again.');
    expect(s.local.deleteLocal).not.toHaveBeenCalled();
    expect(s.onUploaded).not.toHaveBeenCalled();
  });
});

describe('what the phone is doing with a recording, in words (spec 007 FR-L05; convergence)', () => {
  function withSteps() {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const local = {
      loadLocal: vi.fn(async () => blob),
      saveLocal: vi.fn(async () => {}),
      deleteLocal: vi.fn(async () => {}),
      markReceived: vi.fn(async () => {}),
    };
    const deliver = vi.fn(async (_id: string, _audio: Blob, onStep?: (s: { name: string; fraction?: number }) => void) => {
      onStep?.({ name: 'transcribing' });
      onStep?.({ name: 'transcribing', fraction: 0.4 });
      await gate;
      onStep?.({ name: 'uploading' });
      return { via: 'phone' };
    });
    const onUploaded = vi.fn();
    render(<OnPhone held={[]} queued={[QUEUED]} local={local} api={{ uploadAudio: vi.fn() } as never} deliver={deliver as never} onUploaded={onUploaded} onChanged={vi.fn()} />);
    return { deliver, open, onUploaded, local };
  }

  it('says "Transcribing on this device" with its progress, then "Sending to the server", on the recording that is being worked on, and blocks a second tap', async () => {
    const s = withSteps();
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    const line = await within(row(QUEUED)).findByRole('status');
    await waitFor(() => expect(line).toHaveTextContent('Transcribing on this device, 40%'));
    expect(within(row(QUEUED)).getByRole('button', { name: 'Upload again' })).toBeDisabled();
    s.open();
    await waitFor(() => expect(s.onUploaded).toHaveBeenCalledWith(QUEUED, 'queued'));
    expect(within(row(QUEUED)).queryByRole('status')).toBeNull();
  });

  it('does not open a review for a recording that was discarded while the phone worked on it', async () => {
    const local = { loadLocal: vi.fn(async () => blob), saveLocal: vi.fn(), deleteLocal: vi.fn(), markReceived: vi.fn() };
    const onUploaded = vi.fn();
    const onChanged = vi.fn();
    render(<OnPhone held={[]} queued={[QUEUED]} local={local as never} api={{ uploadAudio: vi.fn() } as never} deliver={(async () => ({ via: 'discarded' })) as never} onUploaded={onUploaded} onChanged={onChanged} />);
    await userEvent.click(within(row(QUEUED)).getByRole('button', { name: 'Upload again' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(onUploaded).not.toHaveBeenCalled();
  });
});

