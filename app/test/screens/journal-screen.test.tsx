import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PendingListItem } from '@captains-log/shared';
import { JournalScreen } from '../../src/screens/JournalScreen';

const ID = '11111111-1111-4111-8111-111111111111';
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

function setup(over: { flags?: unknown[] } = {}) {
  const flags = [...(over.flags ?? [])];
  const api = {
    listItems: vi.fn(async () => [item]),
    retry: vi.fn(),
    discardPreview: vi.fn(),
    discard: vi.fn(),
    flags: vi.fn(async () => flags),
    acknowledgeFlag: vi.fn(async () => void flags.pop()),
    getItem: vi.fn(async () => ({ id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE' })),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'a thought', composed: 'A thought.', uncertainSpans: [] })),
    uploadAudio: vi.fn(),
    approve: vi.fn(),
  };
  const deps = {
    api: api as never,
    recorder: { start: vi.fn(), stop: vi.fn(), state: () => 'idle' as const, level: () => 0, on: () => {} } as never,
    local: { saveLocal: vi.fn(), markReceived: vi.fn(), loadLocal: vi.fn(async () => null), deleteLocal: vi.fn(async () => {}) } as never,
    audio: { kept: vi.fn(async () => []), load: vi.fn(async () => null), remove: vi.fn(async () => {}) },
    listLocal: vi.fn(async () => ['a', 'b']),
    uploadLocal: vi.fn(async () => {}),
    syncReminders: vi.fn(async () => ({ enabled: true })),
    refreshAccount: vi.fn(async () => {}),
    onItemsChanged: vi.fn(),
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

  it('offers recordings still waiting on the phone, uploads them, and counts again', async () => {
    const s = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Upload 2 recordings' }));
    expect(s.uploadLocal).toHaveBeenCalledOnce();
    await waitFor(() => expect(s.listLocal.mock.calls.length).toBeGreaterThanOrEqual(2)); // at the start, and after the upload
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
});
