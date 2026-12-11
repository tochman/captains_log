import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { ApiError } from '../../src/api/client';

const ID = '11111111-1111-4111-8111-111111111111';
const status = (stage: string, lastFailure: string | null = null, action = 'NONE') => ({ id: ID, stage, lastFailure, action });

function fakeRecorder() {
  const handlers: Record<string, (r?: unknown) => void> = {};
  return {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }) })),
    state: () => 'idle' as const,
    on: (e: string, cb: (r?: unknown) => void) => {
      handlers[e] = cb;
    },
    emit: (e: string, r?: unknown) => handlers[e]?.(r),
  };
}

function fakeApi(stages: string[] = ['READY_FOR_REVIEW', 'SAVED']) {
  let i = 0;
  return {
    uploadAudio: vi.fn(async () => status('AWAITING_TRANSCRIPTION')),
    getItem: vi.fn(async () => status(stages[Math.min(i++, stages.length - 1)]!)),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'i i walked to the ??bridge??', composed: 'I walked to the bridge', uncertainSpans: [{ start: 16, end: 22 }] })),
    approve: vi.fn(async () => status('AWAITING_SAVE')),
    discard: vi.fn(async () => {}),
  };
}

const local = () => ({ saveLocal: vi.fn(async () => {}), deleteLocal: vi.fn(async () => {}) });

function renderFlow(over: Partial<{ api: ReturnType<typeof fakeApi>; recorder: ReturnType<typeof fakeRecorder>; local: ReturnType<typeof local> }> = {}) {
  const deps = { api: fakeApi(), recorder: fakeRecorder(), local: local(), ...over };
  render(<JournalFlow {...(deps as unknown as Parameters<typeof JournalFlow>[0])} pollMs={0} />);
  return deps;
}

describe('record → review → save screens', () => {
  it('shows the record control immediately and the recording state in text', async () => {
    const { recorder } = renderFlow();
    const record = screen.getByRole('button', { name: 'Tap to record' });
    await userEvent.click(record);
    expect(recorder.start).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Recording');
    expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument();
  });

  it('after stop the owner can discard without anything being sent', async () => {
    const { api, local: l } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    expect(screen.getByRole('status')).toHaveTextContent('Recording stopped');
    await userEvent.click(screen.getByRole('button', { name: 'Discard recording' }));
    expect(api.uploadAudio).not.toHaveBeenCalled();
    expect(l.deleteLocal).toHaveBeenCalledWith(ID);
    expect(screen.getByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
  });

  it('submits once, reviews with the original transcript, saves, and says Saved only when confirmed', async () => {
    const { api, local: l } = renderFlow({ api: fakeApi(['AWAITING_COMPOSITION', 'READY_FOR_REVIEW', 'AWAITING_SAVE', 'SAVED']) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    const submit = screen.getByRole('button', { name: 'Submit for transcription' });
    await userEvent.dblClick(submit);
    expect(api.uploadAudio).toHaveBeenCalledOnce();
    expect(l.saveLocal).toHaveBeenCalledBefore(api.uploadAudio);
    await waitFor(() => expect(l.deleteLocal).toHaveBeenCalledWith(ID)); // receipt confirmed

    const draft = await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(draft).toHaveValue('I walked to the bridge');
    expect(screen.getByText('i i walked to the ??bridge??')).toBeInTheDocument();
    expect(screen.getByText('bridge', { selector: 'mark' })).toBeInTheDocument();

    await userEvent.clear(draft);
    expect(screen.getByRole('button', { name: 'Approve and save' })).toBeDisabled();
    await userEvent.type(draft, 'I walked to the bridge.');
    await userEvent.dblClick(screen.getByRole('button', { name: 'Approve and save' }));
    expect(api.approve).toHaveBeenCalledOnce();
    expect(api.approve).toHaveBeenCalledWith(ID, 'I walked to the bridge.');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved to your journal'));
    expect(api.getItem.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('can discard at review', async () => {
    const { api } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard entry' }));
    expect(api.discard).toHaveBeenCalledWith(ID);
    expect(screen.getByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
  });

  it('explains a denied microphone with a next action', async () => {
    const recorder = fakeRecorder();
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'denied' }));
    renderFlow({ recorder });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/microphone access/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/Settings/);
  });

  it('reports an interrupted recording as not captured, and the 10-minute limit as captured', async () => {
    const recorder = fakeRecorder();
    renderFlow({ recorder });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    recorder.emit('interrupted');
    expect(await screen.findByRole('alert')).toHaveTextContent(/interrupted and was not saved/i);
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    recorder.emit('limit', { id: ID, audio: new Blob(['a']) });
    expect(await screen.findByText(/10-minute limit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit for transcription' })).toBeInTheDocument();
  });

  it('keeps the recording and offers retry when upload fails', async () => {
    const api = fakeApi();
    api.uploadAudio.mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.'));
    const { local: l } = renderFlow({ api });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(l.deleteLocal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(api.uploadAudio).toHaveBeenCalledTimes(2);
  });

  it('shows a plain message when processing needs action', async () => {
    renderFlow({ api: fakeApi(['TRANSCRIPTION_NEEDS_ACTION']) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/kept safely/i);
  });
});

describe('record → review → save failure paths', () => {
  const toReview = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
  };

  it('never says Saved when the save needs action', async () => {
    renderFlow({ api: fakeApi(['READY_FOR_REVIEW', 'SAVE_NEEDS_ACTION']) });
    await toReview();
    await userEvent.click(await screen.findByRole('button', { name: 'Approve and save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/kept safely/i);
    expect(screen.getByRole('status')).not.toHaveTextContent('Saved');
  });

  it('shows a generic message for unexpected errors and no highlight list without uncertain spans', async () => {
    const api = fakeApi();
    api.getReview.mockResolvedValueOnce({ id: ID, transcript: 'plain', composed: 'Plain', uncertainSpans: [] });
    renderFlow({ api });
    await toReview();
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(screen.queryByText(/Check these passages/)).toBeNull();
    api.approve.mockRejectedValueOnce(new Error('boom'));
    await userEvent.click(screen.getByRole('button', { name: 'Approve and save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });

  it('explains a missing microphone and an unknown start failure', async () => {
    const recorder = fakeRecorder();
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'unavailable' }));
    recorder.start.mockRejectedValueOnce(new Error('x'));
    renderFlow({ recorder });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/No microphone/);
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Recording could not start');
  });
});

describe('resuming an item from Pending', () => {
  it('opens straight into review for an existing item', async () => {
    const api = fakeApi(['READY_FOR_REVIEW']);
    render(<JournalFlow {...({ api, recorder: fakeRecorder(), local: local() } as unknown as Parameters<typeof JournalFlow>[0])} pollMs={0} resumeId={ID} />);
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toHaveValue('I walked to the bridge');
    expect(api.uploadAudio).not.toHaveBeenCalled();
  });
});
