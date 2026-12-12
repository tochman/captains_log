import { describe, it, expect } from 'vitest';
import { afterFailure, BACKOFF_MINUTES, MAX_AUTO_ATTEMPTS, isDue, LEASE_MS } from '../../../src/pending/retry-policy';

const NOW = new Date('2026-12-11T10:00:00Z');
const at = (min: number) => new Date(NOW.getTime() + min * 60_000).toISOString();

describe('retry policy (FR-035)', () => {
  it('schedules TRANSIENT failures with backoff 1/2/5/10/20/30 min, then gives RETRIES_EXHAUSTED', () => {
    expect(BACKOFF_MINUTES).toEqual([1, 2, 5, 10, 20, 30]);
    expect(MAX_AUTO_ATTEMPTS).toBe(6);
    for (let n = 0; n < 6; n++) {
      expect(afterFailure({ attemptCount: n }, 'TRANSIENT', NOW)).toEqual({
        kind: 'schedule',
        patch: { attemptCount: n + 1, nextAttemptAt: at(BACKOFF_MINUTES[n]!), lastFailure: 'TRANSIENT', attemptLeaseUntil: null },
      });
    }
    expect(afterFailure({ attemptCount: 6 }, 'TRANSIENT', NOW)).toEqual({ kind: 'needs-action', lastFailure: 'RETRIES_EXHAUSTED' });
  });

  it('waits at least as long as the provider asked (Retry-After), never less than the backoff (FR-035)', () => {
    const wait = (n: number, retryAfterMs?: number) => (afterFailure({ attemptCount: n }, 'TRANSIENT', NOW, retryAfterMs) as { patch: { nextAttemptAt: string } }).patch.nextAttemptAt;
    expect(wait(0, 5 * 60_000)).toBe(at(5)); // asked for 5 min, backoff is 1
    expect(wait(2, 60_000)).toBe(at(5)); // asked for 1 min, backoff is 5: the longer wins
    expect(wait(0, undefined)).toBe(at(1));
    expect(wait(0, 0)).toBe(at(1));
  });

  it('never schedules non-transient failures', () => {
    for (const k of ['QUOTA_EXHAUSTED', 'AUTH_REVOKED', 'PERMISSION_DENIED', 'UNKNOWN'] as const) {
      expect(afterFailure({ attemptCount: 0 }, k, NOW)).toEqual({ kind: 'needs-action', lastFailure: k });
    }
  });

  it('an attempt is due only when not leased and its scheduled time has come', () => {
    const base = { nextAttemptAt: null, attemptLeaseUntil: null };
    expect(isDue(base, NOW)).toBe(true);
    expect(isDue({ ...base, nextAttemptAt: at(1) }, NOW)).toBe(false);
    expect(isDue({ ...base, nextAttemptAt: at(0) }, NOW)).toBe(true);
    expect(isDue({ ...base, attemptLeaseUntil: at(1) }, NOW)).toBe(false);
    expect(isDue({ ...base, attemptLeaseUntil: at(-1) }, NOW)).toBe(true);
    expect(LEASE_MS).toBe(5 * 60_000);
  });
});
