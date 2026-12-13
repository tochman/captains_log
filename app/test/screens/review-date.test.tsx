import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { ReviewDate, longDate } from '../../src/screens/ReviewDate';
import type { JournalDateState } from '@captains-log/shared';

const today: JournalDateState = { today: '2026-12-12', date: '2026-12-12', source: 'TODAY' };
const heard: JournalDateState = { today: '2026-12-12', date: '2024-10-14', source: 'HEARD' };
const question: JournalDateState = { today: '2026-12-12', date: null, source: 'QUESTION', question: 'Which year was that?', candidates: ['2026-10-14', '2025-10-14'] };

function setup(state: JournalDateState | undefined, chosen: string | null = null) {
  const onChoose = vi.fn();
  const view = render(<ReviewDate state={state} chosen={chosen} onChoose={onChoose} />);
  return { onChoose, view };
}

describe('the date an entry will be saved under (spec 009 FR-D03, FR-D12, FR-D15)', () => {
  it('writes the date in words with the weekday', () => {
    expect(longDate('2024-10-14')).toBe('Monday 14 October 2024');
    expect(longDate('2026-12-12')).toBe('Saturday 12 December 2026');
    expect(longDate('2000-01-01')).toBe('Saturday 1 January 2000');
  });

  it('shows today\'s date, and says it is today\'s', () => {
    setup(today);
    const region = screen.getByRole('group', { name: 'Entry date' });
    expect(within(region).getByText('Saturday 12 December 2026')).toBeInTheDocument();
    expect(within(region).getByText(/today/i)).toBeInTheDocument();
  });

  it('shows a date that was heard as the date, with no label: saying it is what put it there', () => {
    setup(heard);
    expect(screen.getByText('Monday 14 October 2024')).toBeInTheDocument();
    expect(screen.queryByText(/heard/i)).toBeNull();
    expect(screen.queryByText(/^today$/i)).toBeNull();
    expect(screen.queryByText(/chosen by you/i)).toBeNull();
  });

  it('shows a date the owner chose, over the one that was heard, and says so', () => {
    setup(heard, '2024-10-15');
    expect(screen.getByText('Tuesday 15 October 2024')).toBeInTheDocument();
    expect(screen.getByText(/chosen by you/i)).toBeInTheDocument();
  });

  it('has nothing to show for a server that does not know about dated entries', () => {
    const { view } = setup(undefined);
    expect(view.container).toBeEmptyDOMElement();
  });

  it('opens a date input on "Change date", capped at today and not before 2000, and hands back what is picked', async () => {
    const { onChoose } = setup(heard);
    const change = screen.getByRole('button', { name: 'Change date' });
    expect(change).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(change);
    const input = screen.getByLabelText('Date') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('max', '2026-12-12');
    expect(input).toHaveAttribute('min', '2000-01-01');
    expect(input.value).toBe('2024-10-14');
    fireEvent.change(input, { target: { value: '2024-09-30' } });
    expect(onChoose).toHaveBeenCalledWith('2024-09-30');
  });

  it('ignores a cleared input rather than choosing no date', async () => {
    const { onChoose } = setup(heard);
    await userEvent.click(screen.getByRole('button', { name: 'Change date' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } });
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('asks the question, announced, with each candidate as a button in words, and no date until one is chosen', async () => {
    const { onChoose } = setup(question);
    expect(screen.getByRole('status')).toHaveTextContent('Which year was that?');
    expect(screen.getByText(/no date chosen yet/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Wednesday 14 October 2026' }));
    expect(onChoose).toHaveBeenCalledWith('2026-10-14');
    await userEvent.click(screen.getByRole('button', { name: 'Tuesday 14 October 2025' }));
    expect(onChoose).toHaveBeenLastCalledWith('2025-10-14');
  });

  it('shows the question no longer once a date is chosen', () => {
    setup(question, '2025-10-14');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Tuesday 14 October 2025')).toBeInTheDocument();
  });

  it('says plainly, with the question, when there are no candidates, and still lets a date be picked', async () => {
    const { onChoose } = setup({ today: '2026-12-12', date: null, source: 'QUESTION', question: 'A journal entry cannot be dated in the future. Which date did you mean?', candidates: [] });
    expect(screen.getByRole('status')).toHaveTextContent('cannot be dated in the future');
    await userEvent.click(screen.getByRole('button', { name: 'Change date' }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });
    expect(onChoose).toHaveBeenCalledWith('2026-12-01');
  });

  it('offers yesterday in one tap, named with its date, and not when it is already the date', async () => {
    const { onChoose, view } = setup(heard);
    const y = screen.getByRole('button', { name: 'Yesterday, Friday 11 December 2026' });
    expect(y).toHaveTextContent('Yesterday');
    await userEvent.click(y);
    expect(onChoose).toHaveBeenCalledWith('2026-12-11');
    view.unmount();
    setup(heard, '2026-12-11');
    expect(screen.queryByRole('button', { name: /^Yesterday/ })).toBeNull();
  });

  it('has no axe violations in any state, every control named, and no pixel font sizes', async () => {
    for (const [state, chosen] of [[today, null], [heard, null], [question, null], [question, '2025-10-14']] as const) {
      const { view } = setup(state, chosen);
      expect((await axe(view.container)).violations).toEqual([]);
      for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
      expect(view.container.querySelectorAll('[style*="px"]')).toHaveLength(0);
      view.unmount();
    }
  });
});
