import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { ApiError } from '../../src/api/client';

const ID = '11111111-1111-4111-8111-111111111111';
const status = (stage: string, lastFailure: string | null = null, action = 'NONE') => ({ id: ID, stage, lastFailure, action });

function fakeRecorder() {
  const handlers: Record<string, (r?: unknown) => void> = {};
  return {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 3 })),
    state: () => 'idle' as const,
    level: vi.fn(() => 0),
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

const local = () => ({
  saveLocal: vi.fn(async () => {}),
  holdLocal: vi.fn<(id: string, audio: Blob) => Promise<void>>(async () => {}),
  deleteLocal: vi.fn(async () => {}),
  markReceived: vi.fn(async () => {}),
  loadLocal: vi.fn(async () => new Blob(['fictional audio'], { type: 'audio/webm' }) as Blob | null),
});

type Extra = { attentionCount?: number; openAppSettings?: () => Promise<void>; onItemsChanged?: () => void; onLocalChanged?: () => void };
function renderFlow(over: Partial<{ api: ReturnType<typeof fakeApi>; recorder: ReturnType<typeof fakeRecorder>; local: ReturnType<typeof local> }> = {}, extra: Extra = {}) {
  const deps = { api: fakeApi(), recorder: fakeRecorder(), local: local(), ...over };
  render(<JournalFlow {...(deps as unknown as Parameters<typeof JournalFlow>[0])} pollMs={0} {...extra} />);
  return deps;
}

describe('record → review → save screens', () => {
  it('shows the record control immediately and the recording state in text', async () => {
    const { recorder } = renderFlow();
    const record = screen.getByRole('button', { name: 'Tap to record' });
    await userEvent.click(record);
    expect(recorder.start).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Recording');
    expect(screen.getByRole('button', { name: 'Tap to stop' })).toBeInTheDocument();
  });

  it('after stop the owner can discard without anything being sent', async () => {
    const { api, local: l } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    expect(screen.getByRole('status')).toHaveTextContent('Recording stopped');
    await userEvent.click(screen.getByRole('button', { name: 'Discard recording' }));
    expect(api.uploadAudio).not.toHaveBeenCalled();
    expect(l.deleteLocal).toHaveBeenCalledWith(ID);
    expect(screen.getByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
  });

  it('submits once, reviews with the original transcript, saves, and says Saved only when confirmed', async () => {
    const { api, local: l } = renderFlow({ api: fakeApi(['AWAITING_COMPOSITION', 'READY_FOR_REVIEW', 'AWAITING_SAVE', 'SAVED']) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    const submit = screen.getByRole('button', { name: 'Submit for transcription' });
    await userEvent.dblClick(submit);
    expect(api.uploadAudio).toHaveBeenCalledOnce();
    expect(l.saveLocal).toHaveBeenCalledBefore(api.uploadAudio);
    await waitFor(() => expect(l.markReceived).toHaveBeenCalledWith(ID)); // receipt confirmed: kept for playback, not queued
    expect(l.deleteLocal).not.toHaveBeenCalled();

    const draft = await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(draft).toHaveValue('I walked to the bridge');
    expect(screen.getByText('i i walked to the ??bridge??')).toBeInTheDocument();
    expect(screen.getByText('bridge', { selector: 'mark' })).toBeInTheDocument();

    await userEvent.clear(draft);
    expect(screen.getByRole('button', { name: 'Approve & save' })).toBeDisabled();
    await userEvent.type(draft, 'I walked to the bridge.');
    await userEvent.dblClick(screen.getByRole('button', { name: 'Approve & save' }));
    expect(api.approve).toHaveBeenCalledOnce();
    expect(api.approve).toHaveBeenCalledWith(ID, 'I walked to the bridge.');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved to your journal'));
    expect(api.getItem.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(l.deleteLocal).toHaveBeenCalledWith(ID); // saved in Google Docs: the phone copy goes
  });

  it('tells the app when an entry stops being pending, so reminders for it are cancelled (FR-034)', async () => {
    const changed = vi.fn();
    renderFlow({ api: fakeApi(['READY_FOR_REVIEW', 'AWAITING_SAVE', 'SAVED']) }, { onItemsChanged: changed });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Approve & save' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved to your journal'));
    expect(changed).toHaveBeenCalledOnce();
  });

  it('tells the app when an entry is discarded at review', async () => {
    const changed = vi.fn();
    renderFlow({}, { onItemsChanged: changed });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
  });

  it('can discard at review', async () => {
    const { api, local: l } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(api.discard).not.toHaveBeenCalled(); // destructive: confirm first (CLAUDE.md §6, US-0604)
    const confirm = screen.getByRole('group', { name: 'Confirm discard' });
    expect(confirm).toHaveTextContent('permanently deletes the recording, the transcription and the draft');
    // The confirmation takes the place of the action row, so it is on screen where the owner tapped
    // (found on a tablet, 2026-12-12: below the fold otherwise).
    expect(screen.queryByRole('button', { name: 'Approve & save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('group', { name: 'Confirm discard' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(api.discard).toHaveBeenCalledWith(ID);
    expect(l.deleteLocal).toHaveBeenCalledWith(ID);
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

  it('offers a button that opens the app settings after a denied microphone (quickstart checklist item 1)', async () => {
    const recorder = fakeRecorder();
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'denied' }));
    const openAppSettings = vi.fn(async () => {});
    renderFlow({ recorder }, { openAppSettings });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open app settings' }));
    expect(openAppSettings).toHaveBeenCalledTimes(1);
    // Back from Settings with access allowed: recording starts and the explanation goes away.
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open app settings' })).toBeNull();
  });

  it('offers no settings button where it cannot open them (browser), nor for other microphone failures', async () => {
    const recorder = fakeRecorder();
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'denied' }));
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'unavailable' }));
    renderFlow({ recorder });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Settings/);
    expect(screen.queryByRole('button', { name: 'Open app settings' })).toBeNull();
    cleanup();
    renderFlow({ recorder }, { openAppSettings: vi.fn(async () => {}) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/No microphone/);
    expect(screen.queryByRole('button', { name: 'Open app settings' })).toBeNull();
  });

  it('keeps the written path when the settings cannot be opened', async () => {
    const recorder = fakeRecorder();
    recorder.start.mockRejectedValueOnce(Object.assign(new Error('x'), { reason: 'denied' }));
    renderFlow({ recorder }, { openAppSettings: vi.fn(async () => Promise.reject(new Error('no activity'))) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open app settings' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Settings › Apps › Captain's Log › Permissions/);
  });

  it('reports an interrupted recording as not captured, and the 10-minute limit as captured', async () => {
    const recorder = fakeRecorder();
    renderFlow({ recorder });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    recorder.emit('interrupted');
    expect(await screen.findByRole('alert')).toHaveTextContent(/interrupted and was not saved/i);
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    recorder.emit('limit', { id: ID, audio: new Blob(['a']), seconds: 600 });
    expect(await screen.findByText(/10-minute limit/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit for transcription' })).toBeInTheDocument();
  });

  it('keeps the recording and offers retry when upload fails', async () => {
    const api = fakeApi();
    api.uploadAudio.mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.'));
    const { local: l } = renderFlow({ api });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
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
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/kept safely/i);
  });
});

describe('record → review → save failure paths', () => {
  const toReview = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
  };

  it('never says Saved when the save needs action, and keeps the recording', async () => {
    const { local: l } = renderFlow({ api: fakeApi(['READY_FOR_REVIEW', 'SAVE_NEEDS_ACTION']) });
    await toReview();
    await userEvent.click(await screen.findByRole('button', { name: 'Approve & save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/kept safely/i);
    expect(screen.getByRole('status')).not.toHaveTextContent('Saved');
    expect(l.deleteLocal).not.toHaveBeenCalled();
  });

  it('shows a generic message for unexpected errors and no highlight list without uncertain spans', async () => {
    const api = fakeApi();
    api.getReview.mockResolvedValueOnce({ id: ID, transcript: 'plain', composed: 'Plain', uncertainSpans: [] });
    renderFlow({ api });
    await toReview();
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    expect(screen.queryByText(/Check these passages/)).toBeNull();
    api.approve.mockRejectedValueOnce(new Error('boom'));
    await userEvent.click(screen.getByRole('button', { name: 'Approve & save' }));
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

describe('a recording that is stopped but not yet submitted survives the app closing (T133, T143, Constitution VI)', () => {
  it('is written to storage the moment it stops, before the owner chooses anything', async () => {
    const changed = vi.fn();
    const { local: l } = renderFlow({}, { onLocalChanged: changed });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    expect(l.holdLocal).toHaveBeenCalledOnce();
    expect(l.holdLocal.mock.calls[0]![0]).toBe(ID);
    expect(l.saveLocal).not.toHaveBeenCalled(); // not in the upload queue: submitting is still the owner's choice
    expect(changed).toHaveBeenCalled();
  });

  it('also when the 10-minute limit stops it', async () => {
    const { recorder, local: l } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    act(() => recorder.emit('limit', { id: ID, audio: new Blob(['a']), seconds: 600 }));
    await waitFor(() => expect(l.holdLocal).toHaveBeenCalledOnce());
  });

  it('can still be submitted or discarded if it could not be written (the audio is in memory)', async () => {
    const { local: l, api } = renderFlow();
    l.holdLocal.mockRejectedValueOnce(new Error('disk full'));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    expect(screen.getByRole('status')).toHaveTextContent('Recording stopped'); // no error, no lost recording
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(api.uploadAudio).toHaveBeenCalledOnce();
  });

  it('is removed from storage when the owner discards it, and the app is told', async () => {
    const changed = vi.fn();
    const { local: l } = renderFlow({}, { onLocalChanged: changed });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    changed.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Discard recording' }));
    expect(l.deleteLocal).toHaveBeenCalledWith(ID);
    expect(changed).toHaveBeenCalledOnce();
  });

  it('moves to the upload queue on submit, and the app is told again once the server has it', async () => {
    const changed = vi.fn();
    renderFlow({}, { onLocalChanged: changed });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    changed.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2)); // queued, then received
  });
});

describe('the connection drops while an entry is being worked on (Constitution IX, FR-046)', () => {
  const offline = () => new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.');

  it('while processing: says so, keeps the entry, and offers to try again instead of spinning for ever', async () => {
    const { api } = renderFlow();
    api.getItem.mockRejectedValueOnce(offline());
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for the connection');
    expect(document.querySelector('.cl-working')).toBeNull(); // no endless spinner
    expect(api.uploadAudio).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toBeInTheDocument();
    expect(api.uploadAudio).toHaveBeenCalledOnce(); // not uploaded again
  });

  it('while saving, a failed check offers Try again, which only checks again', async () => {
    const api = fakeApi(['READY_FOR_REVIEW', 'AWAITING_SAVE', 'SAVED']);
    renderFlow({ api });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    api.getItem.mockRejectedValueOnce(offline());
    await userEvent.click(screen.getByRole('button', { name: 'Approve & save' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(api.approve).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved to your journal'));
    expect(api.approve).toHaveBeenCalledOnce(); // the approval was already sent
  });
});

describe('a recording with nothing in it (spec Edge Cases "empty transcription")', () => {
  const silent = { id: ID, stage: 'TRANSCRIPTION_NEEDS_ACTION', lastFailure: 'EMPTY_TRANSCRIPT', action: 'DISCARD' };
  async function submitSilent() {
    const changed = vi.fn();
    const deps = renderFlow({}, { onItemsChanged: changed });
    deps.api.getItem.mockResolvedValue(silent);
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    return { ...deps, changed };
  }

  it('says that nothing was heard, not that the entry is kept for a retry, and offers to start over', async () => {
    await submitSilent();
    expect(await screen.findByText('Nothing was heard in this recording. You can discard it.')).toBeInTheDocument();
    expect(screen.queryByText(/kept safely/i)).toBeNull(); // a retry cannot help: there is nothing to transcribe
    expect(screen.getByRole('button', { name: 'Discard and record again' })).toBeInTheDocument();
  });

  it('discards it on the server and on the phone, then offers the record control again', async () => {
    const { api, local: l, changed } = await submitSilent();
    await userEvent.click(await screen.findByRole('button', { name: 'Discard and record again' }));
    await waitFor(() => expect(api.discard).toHaveBeenCalledWith(ID));
    expect(l.deleteLocal).toHaveBeenCalledWith(ID);
    expect(await screen.findByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('uses the plain message for any other reason it stopped, and points at Journal', async () => {
    const deps = renderFlow();
    deps.api.getItem.mockResolvedValue({ id: ID, stage: 'COMPOSITION_NEEDS_ACTION', lastFailure: 'QUOTA_EXHAUSTED', action: 'RETRY_LATER' });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The service limit was reached. Try again later.');
    expect(alert).toHaveTextContent(/retry it from Journal/i);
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

describe('record and review screens follow the UI drafts', () => {
  it('titles the screen Today with the date, and Review entry during review', async () => {
    renderFlow();
    expect(screen.getByRole('heading', { level: 2, name: 'Today' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Review entry' })).toBeInTheDocument();
    const transcript = screen.getByText('Original transcription').closest('details');
    expect(transcript).not.toBeNull();
    expect(transcript).not.toHaveAttribute('open');
    expect(transcript).toHaveTextContent('i i walked to the ??bridge??');
  });

  it('counts the recording time while recording', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderFlow();
      await user.click(screen.getByRole('button', { name: 'Tap to record' }));
      expect(screen.getByRole('timer')).toHaveTextContent('00:00:00');
      act(() => vi.advanceTimersByTime(36_000));
      expect(screen.getByRole('timer')).toHaveTextContent('00:00:36');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves Google Docs off the recording screen; only the header badge and Settings show it', () => {
    renderFlow();
    expect(screen.queryByText('Google Docs')).toBeNull();
    expect(screen.queryByText(/Voice capture/)).toBeNull();
    expect(document.querySelector('.cl-destination')).toBeNull();
    expect(screen.queryByText(/attention/i)).toBeNull(); // the count is on the Journal tab
  });

  it('keeps the draft as the only editable text at review and folds the original away', async () => {
    renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for transcription' }));
    await screen.findByRole('heading', { level: 2, name: 'Review entry' });
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Journal draft (editable)' })).toBeInTheDocument();
    expect(screen.getByText('Original transcription').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Play recording' })).toBeInTheDocument();
    expect(document.querySelector('.cl-destination')).toBeNull();
  });
});

describe('playback and a voice-driven waveform (owner request 2026-12-11)', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('plays the recording after stop, before anything is sent, without reading the phone copy', async () => {
    const { api, local: l } = renderFlow();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(l.loadLocal).not.toHaveBeenCalled();
    expect(api.uploadAudio).not.toHaveBeenCalled();
  });

  it('plays the kept recording during review, also when resumed from Journal', async () => {
    const l = local();
    render(<JournalFlow {...({ api: fakeApi(['READY_FOR_REVIEW']), recorder: fakeRecorder(), local: l } as unknown as Parameters<typeof JournalFlow>[0])} pollMs={0} resumeId={ID} />);
    await screen.findByRole('textbox', { name: 'Journal draft (editable)' });
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(l.loadLocal).toHaveBeenCalledWith(ID);
  });

  it('shows the length of the recording just made before it is played', async () => {
    renderFlow({ recorder: Object.assign(fakeRecorder(), { stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 83.4 })) }) });
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tap to stop' }));
    expect(await screen.findByText('0:00 / 1:23')).toBeInTheDocument();
  });

  it('moves the waveform bars with the voice level while recording', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const recorder = fakeRecorder();
      renderFlow({ recorder });
      await user.click(screen.getByRole('button', { name: 'Tap to record' }));
      const bars = () => [...document.querySelectorAll<HTMLElement>('.cl-wave > span')].map((b) => Number(b.style.getPropertyValue('--level')));
      act(() => vi.advanceTimersByTime(300));
      expect(Math.max(...bars())).toBeLessThan(0.15); // silence: flat
      recorder.level.mockReturnValue(0.9);
      act(() => vi.advanceTimersByTime(300));
      expect(Math.max(...bars())).toBeGreaterThan(0.8); // speech: tall bars
      expect(recorder.level).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
