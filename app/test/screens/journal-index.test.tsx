import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import type { JournalIndex as Index } from '@captains-log/shared';
import { ApiError } from '../../src/api/client';
import { JournalIndex } from '../../src/screens/JournalIndex';

const url = (id: string) => `https://docs.google.com/document/d/${id}/edit`;
const index: Index = {
  years: [
    { year: 2026, months: [{ month: 12, available: true, current: true, url: url('d2612') }, { month: 9, available: false, current: false }, { month: 3, available: true, current: false, url: url('d2603') }] },
    { year: 2025, months: [{ month: 11, available: true, current: false, url: url('d2511') }] },
    { year: 2024, months: [{ month: 3, available: true, current: false, url: url('d2403') }] },
  ],
};

function setup(load: () => Promise<Index> = async () => index, openLink = vi.fn(async () => {})) {
  const api = { journalIndex: vi.fn(load) };
  const view = render(<JournalIndex api={api as never} openLink={openLink} />);
  return { api, openLink, ...view };
}

describe('the journal index (FR-J01 to FR-J04)', () => {
  it('lists the years newest first, opens only the newest, and shows its months newest first', async () => {
    setup();
    const years = await screen.findAllByRole('button', { name: /^20\d\d$/ });
    expect(years.map((y) => y.textContent)).toEqual(['2026', '2025', '2024']);
    expect(years.map((y) => y.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false']);
    const open = screen.getByRole('list', { name: '2026' });
    expect(within(open).getAllByRole('listitem').map((li) => li.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('December 2026'), expect.stringContaining('September 2026'), expect.stringContaining('March 2026')]));
    expect(within(open).getAllByRole('listitem').map((li) => li.textContent!.slice(0, 5))).toEqual(['Decem', 'Septe', 'March']);
  });

  it('opens and closes a year with one tap and keeps the others as they are', async () => {
    setup();
    const user = userEvent.setup();
    const y2025 = await screen.findByRole('button', { name: '2025' });
    await user.click(y2025);
    expect(y2025).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /November 2025/ })).toBeVisible();
    expect(screen.getByRole('button', { name: '2026' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(y2025);
    expect(y2025).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(y2025.getAttribute('aria-controls')!)).not.toBeVisible(); // a hidden list has no accessible name, so find it by the toggle's aria-controls
  });

  it('opens the document of the month that is tapped, and nothing else', async () => {
    const { openLink } = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /March 2026/ }));
    expect(openLink).toHaveBeenCalledOnce();
    expect(openLink).toHaveBeenCalledWith(url('d2603'));
  });

  it('keeps the same years open after a document was opened, as when the owner comes back (FR-J03)', async () => {
    const { openLink } = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: '2024' }));
    await user.click(screen.getByRole('button', { name: /March 2024/ }));
    expect(openLink).toHaveBeenCalledWith(url('d2403'));
    expect(screen.getByRole('button', { name: '2024' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: '2026' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('says in words, not only by style, which month is the current one', async () => {
    setup();
    const current = await screen.findByRole('button', { name: /December 2026/ });
    expect(current).toHaveTextContent(/current month/i);
    expect(screen.getByRole('button', { name: /March 2026/ })).not.toHaveTextContent(/current/i);
  });

  it('shows a month without a document as unavailable, in words, and cannot be tapped (FR-J07)', async () => {
    const { openLink } = setup();
    const item = (await screen.findByText(/September 2026/)).closest('li')!;
    expect(item).toHaveTextContent(/unavailable/i);
    expect(within(item).queryByRole('button')).toBeNull();
    expect(openLink).not.toHaveBeenCalled();
  });

  it('tells the owner when a document could not be opened, and stays usable', async () => {
    const { openLink } = setup(undefined, vi.fn(async () => Promise.reject(new Error('no browser'))));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /March 2026/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not open/i);
    await user.click(screen.getByRole('button', { name: /December 2026/ }));
    expect(openLink).toHaveBeenCalledTimes(2);
  });
});

describe('when there is no index to show (FR-J08, FR-J09)', () => {
  it('says it is loading, then shows the index', async () => {
    let release!: (i: Index) => void;
    setup(() => new Promise<Index>((r) => (release = r)));
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
    release(index);
    await screen.findByRole('button', { name: '2026' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('has a short empty state for a journal with no documents yet', async () => {
    setup(async () => ({ years: [] }));
    expect(await screen.findByText(/nothing has been written yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Journal index' })).toBeNull();
  });

  it('points to Settings when Google needs reconnecting, and does not show an empty index or a retry that cannot help', async () => {
    setup(async () => Promise.reject(new ApiError('AUTH_REVOKED', 'RECONNECT_GOOGLE', 409, 'Google access has ended. Reconnect Google to continue.')));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Google access has ended. Reconnect Google to continue.');
    expect(screen.getByText(/reconnect google in settings/i)).toBeInTheDocument();
    expect(screen.queryByText(/nothing has been written yet/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
  });

  it('offers to try again after a temporary failure, and shows the index once it works', async () => {
    let fail = true;
    const { api } = setup(async () => {
      if (fail) throw new ApiError('TRANSIENT', 'RETRY', 503, 'The journal could not be loaded just now. Please try again.');
      return index;
    });
    const user = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
    expect(screen.queryByText(/nothing has been written yet/i)).toBeNull();
    fail = false;
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('button', { name: '2026' })).toBeInTheDocument();
    expect(api.journalIndex).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says there is no connection, with try again, when the request never reached the server', async () => {
    setup(async () => Promise.reject(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.')));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection. Check your network and try again.');
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('gives a plain message for a failure it does not know', async () => {
    setup(async () => Promise.reject(new Error('boom')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});

describe('accessibility (FR-J11)', () => {
  it('has no axe violations in any state, and names each month with its year', async () => {
    const { container, unmount } = setup();
    await screen.findByRole('button', { name: '2026' });
    expect((await axe(container)).violations).toEqual([]);
    expect(screen.getByRole('button', { name: /March 2026/ })).toBeInTheDocument();
    unmount();
    const empty = render(<JournalIndex api={{ journalIndex: async () => ({ years: [] }) } as never} openLink={vi.fn()} />);
    await screen.findByText(/nothing has been written yet/i);
    expect((await axe(empty.container)).violations).toEqual([]);
    empty.unmount();
    const failed = render(<JournalIndex api={{ journalIndex: async () => Promise.reject(new ApiError('TRANSIENT', 'RETRY', 503, 'Try again.')) } as never} openLink={vi.fn()} />);
    await screen.findByRole('alert');
    expect((await axe(failed.container)).violations).toEqual([]);
  });

  it('can be used from the keyboard alone: a year toggles with Enter and a month opens with Space', async () => {
    const { openLink } = setup();
    const user = userEvent.setup();
    const y2025 = await screen.findByRole('button', { name: '2025' });
    y2025.focus();
    await user.keyboard('{Enter}');
    expect(y2025).toHaveAttribute('aria-expanded', 'true');
    screen.getByRole('button', { name: /November 2025/ }).focus();
    await user.keyboard(' ');
    await waitFor(() => expect(openLink).toHaveBeenCalledWith(url('d2511')));
  });
});
