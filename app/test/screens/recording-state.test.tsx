import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { Icon } from '../../src/ui/Icon';

function open() {
  const recorder = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => ({ id: '11111111-1111-4111-8111-111111111111', audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 3 })),
    state: () => 'idle' as const,
    level: () => 0,
    on: () => {},
  };
  const local = { saveLocal: vi.fn(), holdLocal: vi.fn(async () => {}), deleteLocal: vi.fn(), markReceived: vi.fn(), loadLocal: vi.fn() };
  return render(<JournalFlow api={{} as never} recorder={recorder as never} local={local as never} deliver={vi.fn()} pollMs={0} />);
}

describe('a recording in progress looks like one (owner, 2026-12-13: the stop control was only a square)', () => {
  it('shows a live indicator beside the timer, and a stop symbol that is solid, not an outline', async () => {
    const { container } = open();
    expect(container.querySelector('.cl-rec-dot')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Tap to record' }));
    const dot = container.querySelector('.cl-rec-dot');
    expect(dot).not.toBeNull();
    expect(dot).toHaveAttribute('aria-hidden', 'true'); // the "Recording" badge and the timer already say it in words
    const stop = screen.getByRole('button', { name: 'Tap to stop' });
    expect(stop.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
    await userEvent.click(stop);
    expect(container.querySelector('.cl-rec-dot')).toBeNull();
  });

  it('keeps the microphone as an outline, and draws a solid icon only when asked to', () => {
    const { container, rerender } = render(<Icon name="mic" />);
    expect(container.querySelector('svg')).toHaveAttribute('fill', 'none');
    rerender(<Icon name="stop" filled />);
    expect(container.querySelector('svg')).toHaveAttribute('fill', 'currentColor');
  });
});
