import type { FailureKind } from '@captains-log/shared';
import { autoRetries } from './failures';

/** FR-035: bounded automatic retries with backoff, never overlapping. */
export const BACKOFF_MINUTES = [1, 2, 5, 10, 20, 30] as const;
export const MAX_AUTO_ATTEMPTS = BACKOFF_MINUTES.length;
/** Longer than any single provider or Docs call; a crashed attempt blocks retries until it lapses. */
export const LEASE_MS = 5 * 60_000;

export type FailureOutcome =
  | { kind: 'schedule'; patch: { attemptCount: number; nextAttemptAt: string; lastFailure: 'TRANSIENT'; attemptLeaseUntil: null } }
  | { kind: 'needs-action'; lastFailure: FailureKind };

/** `retryAfterMs` is what the provider asked for (Retry-After); the wait is never shorter than that or the backoff. */
export function afterFailure(item: { attemptCount: number }, failure: FailureKind, now: Date, retryAfterMs = 0): FailureOutcome {
  if (!autoRetries(failure)) return { kind: 'needs-action', lastFailure: failure };
  if (item.attemptCount >= MAX_AUTO_ATTEMPTS) return { kind: 'needs-action', lastFailure: 'RETRIES_EXHAUSTED' };
  const wait = Math.max(BACKOFF_MINUTES[item.attemptCount]! * 60_000, retryAfterMs);
  return {
    kind: 'schedule',
    patch: { attemptCount: item.attemptCount + 1, nextAttemptAt: new Date(now.getTime() + wait).toISOString(), lastFailure: 'TRANSIENT', attemptLeaseUntil: null },
  };
}

export const leaseFree = (item: { attemptLeaseUntil: string | null }, now: Date) =>
  !item.attemptLeaseUntil || Date.parse(item.attemptLeaseUntil) <= now.getTime();

export const isDue = (item: { nextAttemptAt: string | null; attemptLeaseUntil: string | null }, now: Date) =>
  leaseFree(item, now) && (!item.nextAttemptAt || Date.parse(item.nextAttemptAt) <= now.getTime());
