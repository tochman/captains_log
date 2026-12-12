import type { PendingListItem } from '@captains-log/shared';

/**
 * Keeps the device's day-23 and day-30 reminders in step with the server's pending items (FR-034),
 * not only when the Journal screen happens to be open: at start, whenever the app returns to the
 * front, and after an entry is saved or discarded. Runs never overlap; calls made during a run are
 * folded into exactly one more run. A failure (offline, signed out, no permission) leaves the
 * reminders that are already scheduled as they are.
 */
export function createReminderKeeper(o: {
  list: () => Promise<PendingListItem[]>;
  sync: (items: PendingListItem[]) => Promise<{ enabled: boolean }>;
  /** Subscribe to the app coming back to the front; returns an unsubscribe. */
  onResume: (cb: () => void) => () => void;
}) {
  let running: Promise<void> | null = null;
  let again = false;

  async function once() {
    try {
      await o.sync(await o.list());
    } catch {
      // Keep what is scheduled; the next refresh tries again.
    }
  }

  function refresh(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await once();
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    refresh,
    /** Refresh now and on every resume. Returns the function that stops it. */
    start() {
      void refresh();
      return o.onResume(() => void refresh());
    },
  };
}
