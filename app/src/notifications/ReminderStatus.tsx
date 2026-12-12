import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import type { createReminderKeeper } from './keep-current';

type Keeper = Pick<ReturnType<typeof createReminderKeeper>, 'start' | 'onStatus'>;

/**
 * Keeps device reminders current while the app is open, and says so on the main screens when they
 * cannot reach the owner (FR-034, spec Edge Cases "notifications turned off"). The notice names the
 * consequence and offers the way to turn them on; it goes away once they are on.
 */
export function ReminderStatus({ keeper, turnOn }: { keeper: Keeper; turnOn: () => Promise<void> }) {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const off = keeper.onStatus(setEnabled);
    const stop = keeper.start();
    return () => {
      off();
      stop();
    };
  }, [keeper]);
  if (enabled) return null;
  return (
    <div className="cl-notice cl-notice--action" role="status">
      <p>Reminders are off, so the notices about waiting entries cannot reach you outside the app.</p>
      <Button onClick={turnOn}>Turn on reminders</Button>
    </div>
  );
}
