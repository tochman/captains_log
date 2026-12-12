import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReminderStatus } from '../../src/notifications/ReminderStatus';

function fakeKeeper() {
  let listener: (on: boolean) => void = () => {};
  const stop = vi.fn();
  const off = vi.fn();
  return {
    keeper: { start: vi.fn(() => stop), onStatus: vi.fn((cb: (on: boolean) => void) => ((listener = cb), off)), refresh: vi.fn(async () => {}) },
    say: (on: boolean) => listener(on),
    stop,
    off,
  };
}

describe('reminders-off notice on the main screens (FR-034, spec Edge Cases)', () => {
  it('starts keeping reminders current, and stops with the screen', () => {
    const f = fakeKeeper();
    const { unmount } = render(<ReminderStatus keeper={f.keeper} turnOn={async () => {}} />);
    expect(f.keeper.start).toHaveBeenCalledOnce();
    unmount();
    expect(f.stop).toHaveBeenCalledOnce();
    expect(f.off).toHaveBeenCalledOnce();
  });

  it('says nothing while reminders can reach the owner', () => {
    const f = fakeKeeper();
    render(<ReminderStatus keeper={f.keeper} turnOn={async () => {}} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says reminders are off, in words, with a way to turn them on, and goes away once they are on', async () => {
    const f = fakeKeeper();
    const turnOn = vi.fn(async () => {});
    render(<ReminderStatus keeper={f.keeper} turnOn={turnOn} />);
    f.say(false);
    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(/reminders are off/i);
    expect(notice).toHaveTextContent(/outside the app/i);
    await userEvent.click(screen.getByRole('button', { name: 'Turn on reminders' }));
    expect(turnOn).toHaveBeenCalledOnce();
    f.say(true);
    await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });
});
