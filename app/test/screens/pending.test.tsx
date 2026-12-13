import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PendingListItem } from '@captains-log/shared';
import { Pending } from '../../src/screens/Pending';
import { App } from '../../src/App';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const base = { createdAt: '2026-12-11T10:00:00.000Z', remindDue: null, remindAt: '2027-01-03T10:00:00.000Z', noticeAt: '2027-01-10T10:00:00.000Z', deleteAt: '2027-01-17T10:00:00.000Z' };
const items = [
  { ...base, id: A, stage: 'COMPOSITION_NEEDS_ACTION', lastFailure: 'RETRIES_EXHAUSTED', action: 'RETRY' },
  { ...base, id: B, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE', remindDue: 'DELETE_NOTICE' },
  { ...base, id: C, stage: 'SAVE_NEEDS_ACTION', lastFailure: 'AUTH_REVOKED', action: 'RECONNECT_GOOGLE' },
];

function setup(over: Partial<{ remindersOn: boolean; kept: string[]; onLoaded: () => void; items: PendingListItem[] }> = {}) {
  const audio = {
    kept: vi.fn(async (pendingIds: string[]) => (over.kept ?? []).filter((id) => pendingIds.includes(id))),
    load: vi.fn(async () => new Blob(['fictional audio'], { type: 'audio/webm' })),
    remove: vi.fn(async () => {}),
  };
  const api = {
    listItems: vi.fn(async () => over.items ?? items),
    retry: vi.fn(async () => ({ id: A, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE' })),
    discardPreview: vi.fn(async () => ({ deletes: ['AUDIO', 'TRANSCRIPT'] })),
    discard: vi.fn(async () => {}),
  };
  const onOpen = vi.fn();
  const syncReminders = vi.fn(async () => ({ enabled: over.remindersOn ?? true }));
  render(
    <Pending
      api={api as unknown as Parameters<typeof Pending>[0]['api']}
      onOpen={onOpen}
      syncReminders={syncReminders}
      audio={audio}
      onLoaded={over.onLoaded}
    />,
  );
  return { api, onOpen, syncReminders, audio };
}

describe('Pending screen (FR-038, FR-039)', () => {
  it('lists stage and next action only, and syncs reminders', async () => {
    const { syncReminders } = setup();
    const list = await screen.findByRole('list', { name: 'Pending entries' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Composing');
    expect(rows[0]).toHaveTextContent('Automatic retries did not succeed');
    expect(rows[1]).toHaveTextContent('Ready for review');
    expect(rows[1]).toHaveTextContent(/will be deleted automatically on/i);
    expect(rows[2]).toHaveTextContent('Reconnect Google');
    expect(syncReminders).toHaveBeenCalledWith(items);
  });

  it('retries an item and continues one that is ready', async () => {
    const { api, onOpen } = setup();
    await screen.findByRole('list', { name: 'Pending entries' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]!);
    expect(api.retry).toHaveBeenCalledWith(A);
    expect(api.listItems).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(onOpen).toHaveBeenCalledWith(B);
  });

  it('reports every reload of the list, so the attention badge can follow (owner, 2026-12-12)', async () => {
    const onLoaded = vi.fn();
    const { api } = setup({ onLoaded });
    await screen.findByRole('list', { name: 'Pending entries' });
    expect(onLoaded).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]!);
    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(2));
    expect(api.listItems).toHaveBeenCalledTimes(2);
  });

  it('shows Retry as busy while the retry is on its way (owner feedback)', async () => {
    const { api } = setup();
    let finish!: () => void;
    api.retry.mockImplementationOnce(() => new Promise((r) => (finish = () => r({ id: A, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE' }))));
    await screen.findByRole('list', { name: 'Pending entries' });
    const retry = screen.getAllByRole('button', { name: 'Retry' })[0]!;
    await userEvent.click(retry);
    expect(retry).toHaveAttribute('aria-busy', 'true');
    await act(async () => finish());
    await waitFor(() => expect(api.listItems).toHaveBeenCalledTimes(2));
  });

  it('discard states what will be deleted and deletes only after confirmation', async () => {
    const { api } = setup();
    await screen.findByRole('list', { name: 'Pending entries' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Discard…' })[0]!);
    const dialog = await screen.findByRole('group', { name: 'Confirm discard' });
    expect(dialog).toHaveTextContent('the recording and the transcription');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(api.discard).not.toHaveBeenCalled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Discard…' })[0]!);
    await userEvent.click(within(await screen.findByRole('group', { name: 'Confirm discard' })).getByRole('button', { name: 'Delete permanently' }));
    expect(api.discard).toHaveBeenCalledWith(A);
  });

  it('leaves the reminders-off notice to the shell so it is not shown twice', async () => {
    setup({ remindersOn: false });
    await screen.findByRole('list', { name: 'Pending entries' });
    expect(screen.queryByText(/reminders are off/i)).toBeNull(); // the notice on every screen says it, with the way to turn them on
  });

  it('shows a plain empty state and errors', async () => {
    const api = { listItems: vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('x')), retry: vi.fn(), discardPreview: vi.fn(), discard: vi.fn() };
    const props = { onOpen: vi.fn(), syncReminders: vi.fn(async () => ({ enabled: true })) };
    const { unmount } = render(<Pending api={api as unknown as Parameters<typeof Pending>[0]['api']} {...props} />);
    expect(await screen.findByText('Nothing is waiting.')).toBeInTheDocument();
    unmount();
    render(<Pending api={api as unknown as Parameters<typeof Pending>[0]['api']} {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});

describe('recordings kept on the phone (owner request 2026-12-11)', () => {
  it('offers playback for every entry whose recording is still on the phone, and tidies the rest', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const { audio } = setup({ kept: [B, 'gone-from-server'] });
    const rows = within(await screen.findByRole('list', { name: 'Pending entries' })).getAllByRole('listitem');
    expect(audio.kept).toHaveBeenCalledWith([A, B, C]); // prunes copies of entries no longer pending
    expect(await within(rows[1]!).findByRole('button', { name: 'Play recording' })).toBeInTheDocument();
    expect(within(rows[0]!).queryByRole('button', { name: 'Play recording' })).toBeNull();
    await userEvent.click(within(rows[1]!).getByRole('button', { name: 'Play recording' }));
    expect(audio.load).toHaveBeenCalledWith(B);
    expect(play).toHaveBeenCalled();
    play.mockRestore();
  });

  it('deletes the phone copy when an entry is discarded', async () => {
    const { api, audio } = setup({ kept: [A] });
    await screen.findByRole('list', { name: 'Pending entries' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Discard…' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(api.discard).toHaveBeenCalledWith(A);
    expect(audio.remove).toHaveBeenCalledWith(A);
  });

  it('points to Settings to reconnect Google', async () => {
    setup();
    expect(await screen.findByText('Reconnect Google in Settings, then retry.')).toBeInTheDocument();
  });
});

describe('Journal screen follows the UI drafts', () => {
  it('is titled Journal and frames pending entries in the amber attention panel with a count', async () => {
    setup();
    expect(screen.getByRole('heading', { level: 2, name: 'Journal' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Pending entries' });
    const panel = list.closest('section')!;
    expect(panel).toHaveClass('lcars-panel--attention');
    expect(panel).toHaveTextContent('3 items');
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(/Voice note – \d{1,2} Dec, \d{2}:\d{2}/);
  });

  it('leaves the Google Docs destination card to Settings', async () => {
    setup();
    await screen.findByRole('list', { name: 'Pending entries' });
    expect(screen.queryByText('Google Docs')).toBeNull();
    expect(document.querySelector('.cl-destination')).toBeNull();
  });
});

describe('attention indicator (FR-039)', () => {
  it('shows a count on Journal without displacing the record control or showing content', () => {
    render(<App attention={2} screens={{ record: () => <button>Tap to record</button>, journal: () => <p>p</p>, settings: () => <p>a</p> }} />);
    expect(screen.getByRole('button', { name: 'Tap to record' })).toBeInTheDocument();
    const journal = screen.getByRole('button', { name: 'Journal, 2 need attention' });
    expect(journal).toHaveTextContent('Journal2');
  });

  it('shows no badge when nothing needs attention', () => {
    render(<App attention={0} screens={{ record: () => null, journal: () => null, settings: () => null }} />);
    expect(screen.getByRole('button', { name: 'Journal' })).toBeInTheDocument();
  });
});

describe('an entry whose save could not be confirmed, or whose document needs a look (spec 001 convergence, FR-033/FR-035)', () => {
  const review = { ...base, id: A, stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS', action: 'REVIEW_DOCUMENT' } as PendingListItem;

  it('offers Retry as well as Discard, so the entry can be tried again once the document has been looked at', async () => {
    const { api } = setup({ items: [review] });
    expect(await screen.findByText(/could not confirm that the entry is in the right place/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(api.retry).toHaveBeenCalledWith(A);
    expect(screen.getByRole('button', { name: /^Discard/ })).toBeInTheDocument();
  });

  it('does not offer Retry for a document the owner has to review as a change (that is its own flow)', async () => {
    setup({ items: [{ ...review, lastFailure: 'DOCUMENT_FLAGGED', action: 'REVIEW_CHANGE' } as PendingListItem] });
    await screen.findByRole('list', { name: 'Pending entries' });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});

