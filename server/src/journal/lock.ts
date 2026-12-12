/**
 * Runs jobs one at a time, in the order they were asked for. The journal has a single writer
 * (data-model.md): finding or creating folders and documents, and updating the manifest, are
 * look-then-write sequences that must not interleave. In-process only, which is enough for the one
 * server process this app runs as (plan.md Complexity Tracking, `ponytail:` single instance).
 */
export function createLock() {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(job: () => Promise<T>): Promise<T> {
      const result = tail.then(job, job);
      tail = result.catch(() => {}); // a failed job does not block the next one
      return result;
    },
  };
}

export type JournalLock = ReturnType<typeof createLock>;
