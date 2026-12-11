import { describe, it, expect, vi } from 'vitest';
import { createLevelMeter } from '../../src/capture/level-meter';

function fakeContext(samples: number[]) {
  const analyser = {
    fftSize: 0,
    getByteTimeDomainData: (buf: Uint8Array) => buf.set(samples.slice(0, buf.length)),
  };
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  const ctx = {
    createAnalyser: () => analyser,
    createMediaStreamSource: vi.fn(() => source),
    close: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
  };
  return { ctx, source, analyser };
}

describe('microphone level meter', () => {
  it('is 0 for silence and rises with louder input, capped at 1', () => {
    const silent = fakeContext(new Array(256).fill(128));
    const meter = createLevelMeter({} as MediaStream, () => silent.ctx as unknown as AudioContext);
    expect(silent.analyser.fftSize).toBe(256);
    expect(silent.source.connect).toHaveBeenCalledWith(silent.analyser); // analysed only, never played back
    expect(meter.level()).toBe(0);

    const quiet = createLevelMeter({} as MediaStream, () => fakeContext(Array.from({ length: 256 }, (_, i) => (i % 2 ? 136 : 120))).ctx as unknown as AudioContext);
    const loud = createLevelMeter({} as MediaStream, () => fakeContext(Array.from({ length: 256 }, (_, i) => (i % 2 ? 255 : 0))).ctx as unknown as AudioContext);
    expect(quiet.level()).toBeGreaterThan(0);
    expect(loud.level()).toBeGreaterThan(quiet.level());
    expect(loud.level()).toBeLessThanOrEqual(1);
  });

  it('resumes a context the WebView started suspended, and shows ordinary speech clearly', () => {
    const f = fakeContext(Array.from({ length: 256 }, (_, i) => (i % 2 ? 141 : 115))); // RMS ≈ 0.1, normal talking
    const meter = createLevelMeter({} as MediaStream, () => f.ctx as unknown as AudioContext);
    expect(f.ctx.resume).toHaveBeenCalled();
    expect(meter.level()).toBeGreaterThan(0.5);
  });

  it('releases the audio graph on close', () => {
    const f = fakeContext(new Array(256).fill(128));
    createLevelMeter({} as MediaStream, () => f.ctx as unknown as AudioContext).close();
    expect(f.source.disconnect).toHaveBeenCalled();
    expect(f.ctx.close).toHaveBeenCalled();
  });
});
