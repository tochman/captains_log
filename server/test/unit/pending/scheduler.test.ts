import { describe, it, expect, vi, afterEach } from 'vitest';
import { startScheduler, TICK_MS } from '../../../src/pending/scheduler';
import type { Pipeline } from '../../../src/pending/pipeline';

afterEach(() => vi.useRealTimers());

describe('scheduler', () => {
  it('ticks at start-up and every 60 s until stopped; errors are reported, not thrown', async () => {
    vi.useFakeTimers();
    const err = new Error('tick failed');
    const tick = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(err).mockResolvedValue(undefined);
    const onError = vi.fn();
    const stop = startScheduler({ tick } as unknown as Pipeline, onError);
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TICK_MS);
    expect(tick).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith(err);
    stop();
    await vi.advanceTimersByTimeAsync(TICK_MS * 3);
    expect(tick).toHaveBeenCalledTimes(2);
  });
});
