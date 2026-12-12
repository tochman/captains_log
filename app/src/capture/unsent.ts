/**
 * Recordings that are on the phone and not yet with the server: stopped but not yet submitted, and
 * queued for upload after a failed or interrupted one. They count towards the attention indicator
 * (FR-039), and the queue is tried again whenever the app returns to the front, not only at
 * start-up (FR-012, US3 scenario 1).
 */
export function createUnsentTracker(d: {
  listHeld: () => Promise<string[]>;
  listQueued: () => Promise<string[]>;
  uploadQueued: () => Promise<unknown>;
  /** Subscribe to the app coming back to the front; returns an unsubscribe. */
  onResume: (cb: () => void) => () => void;
}) {
  let count = 0;
  const listeners = new Set<(n: number) => void>();

  async function refresh() {
    try {
      count = (await d.listHeld()).length + (await d.listQueued()).length;
    } catch {
      return; // keep the last count
    }
    for (const l of listeners) l(count);
  }

  return {
    refresh,
    count: () => count,
    onCount(cb: (n: number) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    /** Count now, and on every return to the front retry the queue first and then count again. */
    start() {
      void refresh();
      return d.onResume(() => {
        void (async () => {
          await d.uploadQueued().catch(() => {}); // offline: they stay queued
          await refresh();
        })();
      });
    },
  };
}
