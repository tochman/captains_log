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

describe('recordings on this phone (FR-012a, FR-038, FR-039, T143)', () => {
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
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer on this phone');
    expect(s.api.uploadAudio).not.toHaveBeenCalled();
  });

  it('discards only after the owner confirms what will be deleted', async () => {
    const s = setup();
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Discard…' }));
    const confirm = within(row(HELD)).getByRole('group', { name: 'Confirm discard' });
    expect(confirm).toHaveTextContent('permanently deletes the recording on this phone');
    expect(s.local.deleteLocal).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(within(row(HELD)).queryByRole('group', { name: 'Confirm discard' })).toBeNull();

    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Discard…' }));
    await userEvent.click(within(row(HELD)).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(s.local.deleteLocal).toHaveBeenCalledWith(HELD));
    expect(s.onChanged).toHaveBeenCalled();
  });
});

describe('recordings on this phone go through the same road as the Record screen (spec 007)', () => {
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
    expect(s.d).toHaveBeenCalledWith(HELD, blob);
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

