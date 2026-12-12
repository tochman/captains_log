import { describe, it, expect, vi } from 'vitest';
import type { PendingListItem } from '@captains-log/shared';
import { createReminderKeeper } from '../../src/notifications/keep-current';

const item = { id: '00000001-1111-4111-8111-111111111111' } as PendingListItem;
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function setup(over: { list?: () => Promise<PendingListItem[]>; sync?: (i: PendingListItem[]) => Promise<{ enabled: boolean }> } = {}) {
  let resume: () => void = () => {};
  const unsubscribe = vi.fn();
  const list = vi.fn(over.list ?? (async () => [item]));
  const sync = vi.fn(over.sync ?? (async () => ({ enabled: true })));
  const keeper = createReminderKeeper({
    list,
    sync,
    onResume: (cb) => {
      resume = cb;
      return unsubscribe;
    },
  });
  return { keeper, list, sync, resume: () => resume(), unsubscribe };
}

describe('keeping device reminders current (FR-034, assessment finding)', () => {
  it('lists the pending items and schedules reminders for exactly those', async () => {
    const { keeper, sync } = setup();
    await keeper.refresh();
    expect(sync).toHaveBeenCalledWith([item]);
  });

  it('refreshes at start and every time the app comes back to the front, and stops when asked', async () => {
    const { keeper, sync, resume, unsubscribe } = setup();
    const stop = keeper.start();
    await flush();
    expect(sync).toHaveBeenCalledTimes(1); // at start, with no need to open the Journal screen
    resume();
    await flush();
    expect(sync).toHaveBeenCalledTimes(2);
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('keeps what is already scheduled when the list cannot be fetched (offline, signed out)', async () => {
    const { keeper, sync } = setup({ list: async () => Promise.reject(new Error('offline')) });
    await expect(keeper.refresh()).resolves.toBeUndefined();
    expect(sync).not.toHaveBeenCalled();
  });

  it('keeps going when scheduling itself fails', async () => {
    const { keeper } = setup({ sync: async () => Promise.reject(new Error('no permission')) });
    await expect(keeper.refresh()).resolves.toBeUndefined();
  });

  it('reports whether reminders can reach the owner, after each run that got an answer', async () => {
    let enabled = false;
    const { keeper } = setup({ sync: async () => ({ enabled }) });
    const seen: boolean[] = [];
    const off = keeper.onStatus((on) => seen.push(on));
    await keeper.refresh();
    enabled = true;
    await keeper.refresh();
    off();
    await keeper.refresh();
    expect(seen).toEqual([false, true]); // nothing after unsubscribing
  });

  it('reports nothing when the run failed: the last known answer stands', async () => {
    const { keeper } = setup({ list: async () => Promise.reject(new Error('offline')) });
    const seen: boolean[] = [];
    keeper.onStatus((on) => seen.push(on));
    await keeper.refresh();
    expect(seen).toEqual([]);
  });

  it('never overlaps: calls made during a run are folded into exactly one more run', async () => {
    let release!: () => void;
    const first = new Promise<void>((r) => (release = r));
    let calls = 0;
    const { keeper, list } = setup({
      list: async () => {
        if (calls++ === 0) await first;
        return [item];
      },
    });
    const a = keeper.refresh();
    const b = keeper.refresh();
    const c = keeper.refresh();
    release();
    await Promise.all([a, b, c]);
    expect(list).toHaveBeenCalledTimes(2); // not 3: the later calls share one follow-up run
  });
});
