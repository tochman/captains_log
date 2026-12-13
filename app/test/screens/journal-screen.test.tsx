import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PendingListItem } from '@captains-log/shared';
import { JournalScreen } from '../../src/screens/JournalScreen';

const ID = '11111111-1111-4111-8111-111111111111';
const HELD = '33333333-3333-4333-8333-333333333333';
const QUEUED = '44444444-4444-4444-8444-444444444444';
const item: PendingListItem = {
  id: ID,
  stage: 'READY_FOR_REVIEW',
  createdAt: '2026-12-11T10:00:00.000Z',
  lastFailure: null,
  action: 'NONE',
  remindDue: null,
  remindAt: '2027-01-03T10:00:00.000Z',
  noticeAt: '2027-01-10T10:00:00.000Z',
  deleteAt: '2027-01-17T10:00:00.000Z',
};
const flag = { documentId: 'd1', flaggedAt: '2026-12-11T10:00:00.000Z', modifiedTime: null, modifiedByOwner: false, historyMayBeIncomplete: true as const };

function setup(over: { flags?: unknown[]; held?: string[]; queued?: string[]; deliver?: (id: string, audio: Blob) => Promise<unknown> } = {}) {
  const flags = [...(over.flags ?? [])];
  const held = [...(over.held ?? [])];
  const queued = [...(over.queued ?? [])];
  const api = {
    listItems: vi.fn(async () => [item]),
    retry: vi.fn(),
    discardPreview: vi.fn(),
    discard: vi.fn(),
    flags: vi.fn(async () => flags),
    acknowledgeFlag: vi.fn(async () => void flags.pop()),
    getItem: vi.fn(async () => ({ id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE' })),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'a thought', composed: 'A thought.', uncertainSpans: [] })),
    uploadAudio: vi.fn(async () => ({ id: HELD, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' })),
    approve: vi.fn(),
    journalIndex: vi.fn(async () => ({ years: [{ year: 2026, months: [{ month: 12, available: true, current: true, url: 'https://docs.google.com/document/d/d12/edit' }] }] })),
  };
  const deps = {
    api: api as never,
    recorder: { start: vi.fn(), stop: vi.fn(), state: () => 'idle' as const, level: () => 0, on: () => {} } as never,
    local: { saveLocal: vi.fn(async () => {}), holdLocal: vi.fn(), markReceived: vi.fn(async () => {}), loadLocal: vi.fn(async () => new Blob(['fictional audio'])), deleteLocal: vi.fn(async () => {}) } as never,
    audio: { kept: vi.fn(async () => []), load: vi.fn(async () => null), remove: vi.fn(async () => {}) },
    listLocal: vi.fn(async () => queued),
    listHeld: vi.fn(async () => held),
    syncReminders: vi.fn(async () => ({ enabled: true })),
    refreshAccount: vi.fn(async () => {}),
    onItemsChanged: vi.fn(),
    onLocalChanged: vi.fn(),
    openLink: vi.fn(async () => {}),
    ...(over.deliver ? { deliver: over.deliver } : {}),
  };
  render(<JournalScreen {...deps} />);
  return { fake: api, ...deps };
}

describe('the Journal screen (US3, FR-039)', () => {
  it('lists pending entries, schedules their reminders and refreshes the attention count', async () => {
    const s = setup();
    expect(await screen.findByRole('list', { name: 'Pending entries' })).toBeInTheDocument();
    await waitFor(() => expect(s.refreshAccount).toHaveBeenCalled());
    expect(s.syncReminders).toHaveBeenCalledWith([item]);
  });

  it('lists each recording on the phone, stopped-but-unsubmitted and queued alike, above the pending entries', async () => {
    setup({ held: [HELD], queued: [QUEUED] });
    const list = await screen.findByRole('list', { name: 'Recordings on this device' });
    expect(list).toHaveTextContent('Not yet submitted');
    expect(list).toHaveTextContent('Waiting to upload');
    expect(await screen.findByRole('list', { name: 'Pending entries' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Upload \d recording/ })).toBeNull(); // the old all-or-nothing button is gone
  });

  it('shows no such list when nothing is waiting on the phone', async () => {
    setup();
    await screen.findByRole('list', { name: 'Pending entries' });
    expect(screen.queryByRole('list', { name: 'Recordings on this device' })).toBeNull();
  });

  it('submitting a held recording sends it and opens it for review', async () => {
    const s = setup({ held: [HELD] });
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for transcription' }));
    await waitFor(() => expect(s.fake.uploadAudio).toHaveBeenCalledWith(HELD, expect.any(Blob)));
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toBeInTheDocument();
    expect(s.onLocalChanged).toHaveBeenCalled(); // the count follows
  });

  it('uploading a queued recording again reloads the pending list', async () => {
    const s = setup({ queued: [QUEUED] });
    await screen.findByRole('list', { name: 'Pending entries' });
    const loads = s.fake.listItems.mock.calls.length;
    await userEvent.click(await screen.findByRole('button', { name: 'Upload again' }));
    await waitFor(() => expect(s.fake.listItems.mock.calls.length).toBeGreaterThan(loads));
  });

  it('opens an entry for review, and goes back to the list', async () => {
    const s = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }));
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toBeInTheDocument();
    expect(s.fake.getReview).toHaveBeenCalledWith(ID);
    await userEvent.click(screen.getByRole('button', { name: 'Back to Journal' }));
    expect(await screen.findByRole('list', { name: 'Pending entries' })).toBeInTheDocument();
  });

  it('reloads the list after an unexpected-change flag is acknowledged, since paused entries resume', async () => {
    const s = setup({ flags: [flag] });
    await userEvent.click(await screen.findByRole('button', { name: /reviewed this/i }));
    await waitFor(() => expect(s.fake.listItems.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('shows the journal index below the pending entries, and a month opens its document through the phone (spec 005)', async () => {
    const s = setup();
    const pending = await screen.findByRole('list', { name: 'Pending entries' });
    const index = await screen.findByRole('list', { name: 'Journal index' });
    expect(pending.compareDocumentPosition(index) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.setup().click(await screen.findByRole('button', { name: /December 2026/ }));
    expect(s.openLink).toHaveBeenCalledWith('https://docs.google.com/document/d/d12/edit');
  });

  it('hides the index while an entry is open for review, and builds it afresh when the owner comes back', async () => {
    const s = setup();
    const user = userEvent.setup();
    await screen.findByRole('list', { name: 'Journal index' });
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    expect(screen.queryByRole('list', { name: 'Journal index' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Back to Journal' }));
    expect(await screen.findByRole('list', { name: 'Journal index' })).toBeInTheDocument();
    expect(s.fake.journalIndex).toHaveBeenCalledTimes(2);
  });

  it('sends the recordings waiting on the phone through the same road as the Record screen (spec 007)', async () => {
    const deliver = vi.fn(async () => ({ via: 'phone' }));
    setup({ queued: [QUEUED], deliver });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Upload again' }));
    await waitFor(() => expect(deliver).toHaveBeenCalledWith(QUEUED, expect.any(Blob), expect.any(Function)));
  });
});

describe('opening the saved entry\'s document from the Journal screen (spec 005 convergence; the screen passes openLink on)', () => {
  it('shows where an entry was saved and opens that month\'s document with the screen\'s own opener', async () => {
    const URL = 'https://docs.google.com/document/d/d-march/edit';
    const s = setup();
    s.fake.getItem.mockResolvedValueOnce({ id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE' });
    s.fake.getItem.mockResolvedValue({ id: ID, stage: 'SAVED', lastFailure: null, action: 'NONE', savedUnder: { date: '2026-03-29', documentUrl: URL } } as never);
    s.fake.approve.mockResolvedValue({ id: ID, stage: 'AWAITING_SAVE', lastFailure: null, action: 'NONE' } as never);
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }));
    await userEvent.click(await screen.findByRole('button', { name: /approve & save/i }));
    expect(await screen.findByText('Saved under Sunday 29 March 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open the document' }));
    expect(s.openLink).toHaveBeenCalledWith(URL);
  });
});

