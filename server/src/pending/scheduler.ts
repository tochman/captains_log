import type { Pipeline } from './pipeline';

export const TICK_MS = 60_000;

/**
 * Runs due retries, retention and restart resume every 60 s, and once at start-up.
 * ponytail: one in-process timer, so run a single server instance; leases (attemptLeaseUntil)
 * keep a second instance from overlapping attempts, but there is no cross-instance coordination.
 */
export function startScheduler(pipeline: Pipeline, onError: (err: unknown) => void) {
  const tick = () => pipeline.tick().catch(onError);
  void tick();
  const timer = setInterval(tick, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
