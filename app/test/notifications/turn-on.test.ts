import { describe, it, expect, vi } from 'vitest';
import { createTurnOnReminders } from '../../src/notifications/turn-on';

const rig = (display: string, openSettings?: () => Promise<void>) => {
  const requestPermissions = vi.fn(async () => ({ display }));
  const refresh = vi.fn(async () => {});
  return { run: createTurnOnReminders({ requestPermissions, openSettings, refresh }), requestPermissions, refresh };
};

describe('turning reminders on (FR-034)', () => {
  it('asks for permission, and when it is given, schedules the reminders', async () => {
    const open = vi.fn(async () => {});
    const r = rig('granted', open);
    await r.run();
    expect(r.requestPermissions).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    expect(r.refresh).toHaveBeenCalledOnce();
  });

  it('when Android will not ask again, opens this app\'s settings page so the owner can allow them there', async () => {
    const open = vi.fn(async () => {});
    const r = rig('denied', open);
    await r.run();
    expect(open).toHaveBeenCalledOnce();
    expect(r.refresh).toHaveBeenCalledOnce(); // and checks again, which also happens when the app returns to the front
  });

  it('where there is no settings page to open (a browser), it just checks again', async () => {
    const r = rig('denied');
    await expect(r.run()).resolves.toBeUndefined();
    expect(r.refresh).toHaveBeenCalledOnce();
  });
});
