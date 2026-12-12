import { describe, it, expect, vi, afterEach } from 'vitest';
import { measureDuration } from '../../src/ui/measure-duration';

afterEach(() => vi.useRealTimers());

/** A stand-in for an <audio> element whose events the test fires by hand. */
function fakeAudio() {
  const el = {
    preload: '',
    src: '',
    duration: NaN,
    currentTime: 0,
    onloadedmetadata: null as null | (() => void),
    ontimeupdate: null as null | (() => void),
    onerror: null as null | (() => void),
    removeAttribute: vi.fn(),
  };
  return el;
}

describe('measureDuration', () => {
  it('returns the length when the file states it', async () => {
    const el = fakeAudio();
    const result = measureDuration('blob:x', () => el as unknown as HTMLAudioElement);
    expect(el.src).toBe('blob:x');
    el.duration = 12.5;
    el.onloadedmetadata?.();
    await expect(result).resolves.toBe(12.5);
  });

  it('seeks past the end to make the player work the length out when the file has none', async () => {
    const el = fakeAudio();
    const result = measureDuration('blob:x', () => el as unknown as HTMLAudioElement);
    el.duration = Infinity;
    el.onloadedmetadata?.();
    expect(el.currentTime).toBeGreaterThan(1e6);
    el.duration = 4.2; // known once the player has reached the end
    el.ontimeupdate?.();
    await expect(result).resolves.toBe(4.2);
  });

  it('keeps waiting through updates that still have no length', async () => {
    const el = fakeAudio();
    const result = measureDuration('blob:x', () => el as unknown as HTMLAudioElement);
    el.duration = Infinity;
    el.onloadedmetadata?.();
    el.ontimeupdate?.();
    el.duration = 7;
    el.ontimeupdate?.();
    await expect(result).resolves.toBe(7);
  });

  it('gives null for an empty recording, an unreadable file, or no answer in time', async () => {
    const empty = fakeAudio();
    const a = measureDuration('blob:x', () => empty as unknown as HTMLAudioElement);
    empty.duration = 0;
    empty.onloadedmetadata?.();
    await expect(a).resolves.toBeNull();

    const broken = fakeAudio();
    const b = measureDuration('blob:x', () => broken as unknown as HTMLAudioElement);
    broken.onerror?.();
    await expect(b).resolves.toBeNull();

    vi.useFakeTimers();
    const silent = fakeAudio();
    const c = measureDuration('blob:x', () => silent as unknown as HTMLAudioElement, 3000);
    vi.advanceTimersByTime(3000);
    await expect(c).resolves.toBeNull();
  });
});
