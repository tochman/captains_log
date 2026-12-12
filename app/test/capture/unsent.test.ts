import { describe, it, expect, vi } from 'vitest';
import { createUnsentTracker } from '../../src/capture/unsent';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function rig(o: { held?: string[]; queued?: string[]; upload?: () => Promise<unknown> } = {}) {
  const calls: string[] = [];
  let resume: () => void = () => {};
  const unsubscribe = vi.fn();
  const held = o.held ?? [];
  const queued = o.queued ?? [];
  const tracker = createUnsentTracker({
    listHeld: async () => (calls.push('listHeld'), held),
    listQueued: async () => (calls.push('listQueued'), queued),
    uploadQueued: async () => {
      calls.push('upload');
      await o.upload?.();
    },
    onResume: (cb) => {
      resume = cb;
      return unsubscribe;
    },
  });
  return { tracker, calls, resume: () => resume(), unsubscribe, held, queued };
}

describe('recordings that are on the phone and not yet with the server (FR-012, FR-039, T143)', () => {
  it('counts the stopped-but-unsubmitted and the queued-for-upload together, and tells the app', async () => {
    const r = rig({ held: ['a'], queued: ['b', 'c'] });
    const seen: number[] = [];
    r.tracker.onCount((n) => seen.push(n));
    await r.tracker.refresh();
    expect(r.tracker.count()).toBe(3);
    expect(seen).toEqual([3]);
    r.held.length = 0;
    await r.tracker.refresh();
    expect(seen).toEqual([3, 2]);
  });

  it('stops telling a subscriber that has left', async () => {
    const r = rig({ held: ['a'] });
    const seen: number[] = [];
    const off = r.tracker.onCount((n) => seen.push(n));
    await r.tracker.refresh();
    off();
    await r.tracker.refresh();
    expect(seen).toEqual([1]);
  });

  it('counts at start, and on every return to the front tries the queued uploads again before counting', async () => {
    const r = rig({ queued: ['b'] });
    const stop = r.tracker.start();
    await flush();
    expect(r.calls).toEqual(['listHeld', 'listQueued']); // start: count only; the start-up upload is main.tsx's
    r.calls.length = 0;
    r.resume();
    await flush();
    expect(r.calls).toEqual(['upload', 'listHeld', 'listQueued']);
    stop();
    expect(r.unsubscribe).toHaveBeenCalledOnce();
  });

  it('keeps counting when the upload fails (offline): the recordings are still there', async () => {
    const r = rig({ queued: ['b'], upload: async () => Promise.reject(new Error('offline')) });
    r.tracker.start();
    r.resume();
    await flush();
    expect(r.tracker.count()).toBe(1);
  });

  it('keeps the last count when the folders cannot be listed', async () => {
    const tracker = createUnsentTracker({
      listHeld: async () => Promise.reject(new Error('storage')),
      listQueued: async () => [],
      uploadQueued: async () => {},
      onResume: () => () => {},
    });
    await expect(tracker.refresh()).resolves.toBeUndefined();
    expect(tracker.count()).toBe(0);
  });
});
