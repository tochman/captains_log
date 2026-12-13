import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { FAILURE_MESSAGES } from '@captains-log/shared';
import { JournalFlow } from '../../src/screens/JournalFlow';

// What the owner is told after approving (owner report 2026-12-13: it said "Saved" and the entry was nowhere).
const ID = '11111111-1111-4111-8111-111111111111';
const URL = 'https://docs.google.com/document/d/doc-march/edit';
const base: Record<string, unknown> = { id: ID, lastFailure: null, action: 'NONE', transcribedBy: 'CLOUD' };

function setup(after: object, openLink?: (url: string) => void | Promise<unknown>) {
  const api = {
    uploadAudio: vi.fn(),
    getItem: vi.fn(async () => ({ ...base, ...after })),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'we walked', composed: 'We walked.', uncertainSpans: [], transcribedBy: 'CLOUD' })),
    approve: vi.fn(async () => ({ ...base, stage: 'AWAITING_SAVE' })),
    discard: vi.fn(),
  };
  const local = { saveLocal: vi.fn(), holdLocal: vi.fn(), deleteLocal: vi.fn(async () => {}), markReceived: vi.fn(), loadLocal: vi.fn(async () => null) };
  const recorder = { start: vi.fn(), stop: vi.fn(), state: () => 'idle' as const, level: () => 0, on: () => {} };
  // The review is reached from the item's own status; this one asks for review first, then answers the save.
  api.getItem.mockResolvedValueOnce({ ...base, stage: 'READY_FOR_REVIEW' });
  const view = render(<JournalFlow api={api as never} recorder={recorder as never} local={local as never} resumeId={ID} pollMs={0} {...(openLink ? { openLink } : {})} />);
  return { api, view };
}
const approve = async () => userEvent.click(await screen.findByRole('button', { name: /approve & save/i }));

describe('after approving', () => {
  it('says which day the entry was saved under and offers that month\'s document', async () => {
    const openLink = vi.fn();
    setup({ stage: 'SAVED', savedUnder: { date: '2026-03-29', documentUrl: URL } }, openLink);
    await approve();
    expect(await screen.findByText('Saved under Sunday 29 March 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open the document' }));
    expect(openLink).toHaveBeenCalledWith(URL);
  });

  it('still says it is saved, and no more than that, when the server does not say where (an older server)', async () => {
    setup({ stage: 'SAVED' }, vi.fn());
    await approve();
    expect(await screen.findByText('Saved to your journal')).toBeInTheDocument();
    expect(screen.queryByText(/Saved under/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open the document' })).toBeNull();
  });

  it('offers no link where the app cannot open one', async () => {
    setup({ stage: 'SAVED', savedUnder: { date: '2026-03-29', documentUrl: URL } });
    await approve();
    expect(await screen.findByText('Saved under Sunday 29 March 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open the document' })).toBeNull();
  });

  it('says it could not open the document, in words, if opening fails', async () => {
    setup({ stage: 'SAVED', savedUnder: { date: '2026-03-29', documentUrl: URL } }, vi.fn(async () => Promise.reject(new Error('no browser'))));
    await approve();
    await userEvent.click(await screen.findByRole('button', { name: 'Open the document' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not open the document');
  });

  it('is not "saved" when the server could not confirm the entry: it says why and that the entry is kept', async () => {
    setup({ stage: 'SAVE_NEEDS_ACTION', lastFailure: 'STRUCTURE_AMBIGUOUS', action: 'REVIEW_DOCUMENT' }, vi.fn());
    await approve();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(FAILURE_MESSAGES.STRUCTURE_AMBIGUOUS);
    expect(alert).toHaveTextContent('kept safely');
    expect(screen.queryByText(/Saved/i)).toBeNull();
  });

  it('has no accessibility violations in the saved state', async () => {
    const { view } = setup({ stage: 'SAVED', savedUnder: { date: '2026-03-29', documentUrl: URL } }, vi.fn());
    await approve();
    await screen.findByText('Saved under Sunday 29 March 2026');
    expect((await axe(view.container)).violations).toEqual([]);
  });
});
