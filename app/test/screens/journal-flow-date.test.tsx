import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { ApiError } from '../../src/api/client';
import type { JournalDateState } from '@captains-log/shared';

const ID = '11111111-1111-4111-8111-111111111111';
const status = (stage: string) => ({ id: ID, stage, lastFailure: null, action: 'NONE', transcribedBy: 'CLOUD' });

function setup(journalDate: JournalDateState | undefined, over: { transcript?: string; composed?: string; approve?: () => Promise<unknown> } = {}) {
  const api = {
    uploadAudio: vi.fn(),
    getItem: vi.fn(async () => status('READY_FOR_REVIEW')),
    getReview: vi.fn(async () => ({ id: ID, transcript: over.transcript ?? 'we walked by the lake', composed: over.composed ?? 'We walked by the lake.', uncertainSpans: [], transcribedBy: 'CLOUD', ...(journalDate ? { journalDate } : {}) })),
    approve: vi.fn(over.approve ?? (async () => status('AWAITING_SAVE'))),
    discard: vi.fn(),
  };
  const local = { saveLocal: vi.fn(), holdLocal: vi.fn(), deleteLocal: vi.fn(async () => {}), markReceived: vi.fn(), loadLocal: vi.fn(async () => null) };
  const recorder = { start: vi.fn(), stop: vi.fn(), state: () => 'idle' as const, level: () => 0, on: () => {} };
  const view = render(<JournalFlow api={api as never} recorder={recorder as never} local={local as never} resumeId={ID} pollMs={0} />);
  return { api, view };
}
const today: JournalDateState = { today: '2026-12-12', date: '2026-12-12', source: 'TODAY' };
const heard: JournalDateState = { today: '2026-12-12', date: '2024-10-14', source: 'HEARD' };
const question: JournalDateState = { today: '2026-12-12', date: null, source: 'QUESTION', question: 'Which year was that?', candidates: ['2026-10-14', '2025-10-14'] };
const approveButton = () => screen.findByRole('button', { name: /approve & save/i });

describe('the review shows and sends the journal date (spec 009 US1, US2, US3)', () => {
  it('shows the date above the draft, and approves without a date when it is today\'s, as before', async () => {
    const { api } = setup(today);
    expect(await screen.findByRole('group', { name: 'Entry date' })).toHaveTextContent('Saturday 12 December 2026');
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.');
  });

  it('sends the date that was heard', async () => {
    const { api } = setup(heard);
    expect(await screen.findByText('Monday 14 October 2024')).toBeInTheDocument();
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.', '2024-10-14');
  });

  it('sends the date the owner changed it to, with the draft as edited', async () => {
    const { api } = setup(heard);
    await userEvent.click(await screen.findByRole('button', { name: 'Change date' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2024-09-30' } });
    expect(screen.getByText('Monday 30 September 2024')).toBeInTheDocument();
    expect(screen.getByText(/chosen by you/i)).toBeInTheDocument();
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.', '2024-09-30');
  });

  it('corrects a date to yesterday in two taps: the shortcut, then approve', async () => {
    const { api } = setup(heard);
    await userEvent.click(await screen.findByRole('button', { name: /^Yesterday/ }));
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.', '2026-12-11');
  });

  it('sends a changed date also when the entry started out as today\'s', async () => {
    const { api } = setup(today);
    await userEvent.click(await screen.findByRole('button', { name: 'Change date' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.', '2026-12-01');
  });

  it('holds back approval while a question is open, says why, and approves once a candidate is chosen', async () => {
    const { api } = setup(question);
    const approve = await approveButton();
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription(/choose a date/i);
    expect(within(screen.getByRole('group', { name: 'Entry date' })).getByRole('status')).toHaveTextContent('Which year was that?');
    await userEvent.click(screen.getByRole('button', { name: 'Tuesday 14 October 2025' }));
    expect(await approveButton()).toBeEnabled();
    await userEvent.click(await approveButton());
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.', '2025-10-14');
  });

  it('shows the original transcription with what was said, and a draft without it', async () => {
    setup(heard, { transcript: 'Create a journal entry for 14 October 2024. We walked by the lake.', composed: 'We walked by the lake.' });
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toHaveValue('We walked by the lake.');
    expect(screen.getByText('Create a journal entry for 14 October 2024. We walked by the lake.')).toBeInTheDocument();
  });

  it('says the server\'s plain message when it refuses the date, and stays on the review with the draft kept', async () => {
    const { api } = setup(heard, { approve: async () => { throw new ApiError('VALIDATION', 'NONE', 400, 'A journal entry cannot be dated in the future.'); } });
    await userEvent.click(await approveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('A journal entry cannot be dated in the future.');
    expect(screen.getByRole('textbox', { name: 'Journal draft (editable)' })).toHaveValue('We walked by the lake.');
    expect(screen.getByText('Monday 14 October 2024')).toBeInTheDocument();
    expect(api.approve).toHaveBeenCalledTimes(1);
  });

  it('works against a server that does not know about dated entries: no date block, approval as before', async () => {
    const { api } = setup(undefined);
    await userEvent.click(await approveButton());
    expect(screen.queryByRole('group', { name: 'Entry date' })).toBeNull();
    expect(api.approve).toHaveBeenCalledWith(ID, 'We walked by the lake.');
  });

  it('has no axe violations with a date, and with a question', async () => {
    const a = setup(heard);
    await screen.findByRole('group', { name: 'Entry date' });
    expect((await axe(a.view.container)).violations).toEqual([]);
    a.view.unmount();
    const b = setup(question);
    await screen.findByText('Which year was that?');
    expect((await axe(b.view.container)).violations).toEqual([]);
    await waitFor(() => expect(screen.getByRole('button', { name: /approve & save/i })).toBeDisabled());
  });
});
