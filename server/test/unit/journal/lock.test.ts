import { describe, it, expect } from 'vitest';
import { createLock } from '../../../src/journal/lock';

const tick = () => new Promise<void>((r) => setImmediate(r));

describe('journal lock (FR-020, data-model.md single-writer rule)', () => {
  it('runs one job at a time, in the order they were asked for', async () => {
    const lock = createLock();
    const events: string[] = [];
    const job = (name: string) => lock.run(async () => {
      events.push(`${name} start`);
      await tick();
      await tick();
      events.push(`${name} end`);
    });
    await Promise.all([job('a'), job('b'), job('c')]);
    expect(events).toEqual(['a start', 'a end', 'b start', 'b end', 'c start', 'c end']);
  });

  it('returns each job\'s own result, and a failing job neither blocks nor fails the next one', async () => {
    const lock = createLock();
    const failing = lock.run(async () => {
      throw new Error('boom');
    });
    const next = lock.run(async () => 42);
    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe(42);
  });
});
