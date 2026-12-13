import { describe, it, expect, vi } from 'vitest';
import { createKeepAwake } from '../../src/capture/keep-awake';

describe('keep the device awake while recording (US-0607)', () => {
  it('asks the native side to keep the screen on, and to stop', async () => {
    const set = vi.fn(async () => {});
    const keep = createKeepAwake({ set });
    keep(true);
    keep(false);
    expect(set.mock.calls).toEqual([[{ on: true }], [{ on: false }]]);
  });

  it('does nothing where there is no native side (a browser, a test)', () => {
    expect(() => createKeepAwake(null)(true)).not.toThrow();
  });

  it('never lets a failure reach the recording: a rejected call and a thrown one are both swallowed', async () => {
    const rejecting = createKeepAwake({ set: () => Promise.reject(new Error('no')) });
    const throwing = createKeepAwake({
      set: () => {
        throw new Error('no');
      },
    });
    expect(() => rejecting(true)).not.toThrow();
    expect(() => throwing(false)).not.toThrow();
    await Promise.resolve();
  });
});
