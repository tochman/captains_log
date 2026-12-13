import { describe, it, expect, vi } from 'vitest';
import { createRecorder, RECORDING_LIMIT_MS } from '../../src/capture/recorder';

class FakeMediaRecorder {
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  mimeType = 'audio/webm';
  state = 'inactive';
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['fictional audio'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}

function setup(getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream), now: () => number = Date.now, keepAwake: (on: boolean) => void = () => {}) {
  let background: () => void = () => {};
  const timers: (() => void)[] = [];
  const recorder = createRecorder({
    getUserMedia,
    createMediaRecorder: () => new FakeMediaRecorder() as unknown as MediaRecorder,
    onAppBackground: (cb) => {
      background = cb;
      return () => {};
    },
    setTimer: (cb, ms) => {
      expect(ms).toBe(RECORDING_LIMIT_MS);
      timers.push(cb);
      return timers.length;
    },
    clearTimer: () => {},
    now,
    keepAwake,
  });
  return { recorder, getUserMedia, goBackground: () => background(), fireLimit: () => timers.at(-1)!() };
}

describe('recorder (FR-008–FR-010)', () => {
  it('asks for the microphone only when recording is first requested', async () => {
    const { recorder, getUserMedia } = setup();
    expect(getUserMedia).not.toHaveBeenCalled();
    await recorder.start();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(recorder.state()).toBe('recording');
  });

  it('stop returns the audio with a new UUID v4 operation id', async () => {
    const { recorder } = setup();
    await recorder.start();
    const r = await recorder.stop();
    expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(r.audio.size).toBeGreaterThan(0);
    expect(recorder.state()).toBe('idle');
  });

  it('reports how long it recorded, since the WebM it writes carries no length', async () => {
    const clock = vi.fn().mockReturnValueOnce(10_000).mockReturnValueOnce(13_500);
    const { recorder } = setup(undefined, clock);
    await recorder.start();
    expect((await recorder.stop()).seconds).toBe(3.5);
  });

  it('does not open the microphone a second time while it is already recording', async () => {
    const { recorder, getUserMedia } = setup();
    await recorder.start();
    await recorder.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(recorder.state()).toBe('recording');
    expect((await recorder.stop()).audio.size).toBeGreaterThan(0); // the one recording is intact
  });

  it('maps denied and missing microphones to plain reasons', async () => {
    const denied = setup(vi.fn(async () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }))));
    await expect(denied.recorder.start()).rejects.toMatchObject({ reason: 'denied' });
    const missing = setup(vi.fn(async () => Promise.reject(Object.assign(new Error('x'), { name: 'NotFoundError' }))));
    await expect(missing.recorder.start()).rejects.toMatchObject({ reason: 'unavailable' });
    const other = setup(vi.fn(async () => Promise.reject(new Error('x'))));
    await expect(other.recorder.start()).rejects.toMatchObject({ reason: 'failed' });
  });

  it('going to the background discards the partial recording (never reported as captured)', async () => {
    const { recorder, goBackground } = setup();
    const onInterrupted = vi.fn();
    recorder.on('interrupted', onInterrupted);
    await recorder.start();
    goBackground();
    expect(onInterrupted).toHaveBeenCalledOnce();
    expect(recorder.state()).toBe('idle');
    await expect(recorder.stop()).rejects.toThrow(/not recording/);
  });

  it('stops automatically at the 10-minute limit and hands over the recording', async () => {
    const { recorder, fireLimit } = setup();
    const onLimit = vi.fn();
    recorder.on('limit', onLimit);
    await recorder.start();
    fireLimit();
    await vi.waitFor(() => expect(onLimit).toHaveBeenCalledOnce());
    expect(onLimit.mock.calls[0]![0].audio.size).toBeGreaterThan(0);
  });

  it('ignores background events when not recording', () => {
    const { recorder, goBackground } = setup();
    const onInterrupted = vi.fn();
    recorder.on('interrupted', onInterrupted);
    goBackground();
    expect(onInterrupted).not.toHaveBeenCalled();
  });
});

describe('interruptions that do not background the app (FR-010)', () => {
  function rig() {
    const track = { stop: vi.fn(), onended: null as null | (() => void) };
    const mrs: FakeMediaRecorder[] = [];
    const recorder = createRecorder({
      getUserMedia: async () => ({ getTracks: () => [track] }) as unknown as MediaStream,
      createMediaRecorder: () => {
        const mr = new FakeMediaRecorder();
        mrs.push(mr);
        return mr as unknown as MediaRecorder;
      },
      onAppBackground: () => () => {},
      setTimer: () => 1,
      clearTimer: () => {},
    });
    const interrupted = vi.fn();
    recorder.on('interrupted', interrupted);
    return { recorder, track, mr: () => mrs[0]!, interrupted };
  }

  it('a microphone that ends (taken by a call or another app) is an interruption, not a captured recording', async () => {
    const { recorder, track, interrupted } = rig();
    await recorder.start();
    track.onended!();
    expect(interrupted).toHaveBeenCalledOnce();
    expect(recorder.state()).toBe('idle');
    await expect(recorder.stop()).rejects.toThrow('not recording');
  });

  it('a MediaRecorder error is an interruption too', async () => {
    const { recorder, mr, interrupted } = rig();
    await recorder.start();
    (mr() as unknown as { onerror: () => void }).onerror();
    expect(interrupted).toHaveBeenCalledOnce();
    expect(recorder.state()).toBe('idle');
  });

  it('reports one interruption however many signals arrive, and none once the recording is stopped', async () => {
    const { recorder, track, mr, interrupted } = rig();
    await recorder.start();
    track.onended!();
    (mr() as unknown as { onerror: () => void }).onerror();
    expect(interrupted).toHaveBeenCalledOnce();

    await recorder.start();
    await recorder.stop();
    track.onended?.();
    expect(interrupted).toHaveBeenCalledOnce(); // the normal stop ended the track; that is not an interruption
  });
});

describe('voice level for the waveform (owner request 2026-12-11)', () => {
  it('reports the live microphone level while recording and 0 otherwise, and closes the meter at stop', async () => {
    const close = vi.fn();
    let level = 0.6;
    const createLevelMeter = vi.fn(() => ({ level: () => level, close }));
    const recorder = createRecorder({
      getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream,
      createMediaRecorder: () => new FakeMediaRecorder() as unknown as MediaRecorder,
      onAppBackground: () => () => {},
      setTimer: () => 1,
      clearTimer: () => {},
      createLevelMeter,
    });
    expect(recorder.level()).toBe(0);
    await recorder.start();
    expect(recorder.level()).toBe(0.6);
    level = 0.1;
    expect(recorder.level()).toBe(0.1);
    await recorder.stop();
    expect(close).toHaveBeenCalledOnce();
    expect(recorder.level()).toBe(0);
  });

  it('still records when the meter fails after it has started: the level reads 0 and the recording is intact (FR-009a)', async () => {
    let broken = false;
    const recorder = createRecorder({
      getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream,
      createMediaRecorder: () => new FakeMediaRecorder() as unknown as MediaRecorder,
      onAppBackground: () => () => {},
      setTimer: () => 1,
      clearTimer: () => {},
      createLevelMeter: () => ({
        level: () => {
          if (broken) throw new Error('analyser closed');
          return 0.5;
        },
        close: () => {
          throw new Error('already closed'); // closing a dead meter must not lose the recording either
        },
      }),
    });
    await recorder.start();
    expect(recorder.level()).toBe(0.5);
    broken = true;
    expect(() => recorder.level()).not.toThrow();
    expect(recorder.level()).toBe(0);
    expect((await recorder.stop()).audio.size).toBeGreaterThan(0);
  });

  it('still records when the meter cannot start', async () => {
    const recorder = createRecorder({
      getUserMedia: async () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream,
      createMediaRecorder: () => new FakeMediaRecorder() as unknown as MediaRecorder,
      onAppBackground: () => () => {},
      setTimer: () => 1,
      clearTimer: () => {},
      createLevelMeter: () => {
        throw new Error('no AudioContext');
      },
    });
    await recorder.start();
    expect(recorder.state()).toBe('recording');
    expect(recorder.level()).toBe(0);
    expect((await recorder.stop()).audio.size).toBeGreaterThan(0);
  });

  it('records without a meter where Web Audio is unavailable', async () => {
    const { recorder } = setup();
    await recorder.start();
    expect(recorder.level()).toBe(0);
  });
});

describe('the device stays awake exactly while a recording is in progress (US-0607)', () => {
  const track = () => {
    const t: { stop: () => void; onended: (() => void) | null } = { stop: vi.fn(), onended: null };
    return t;
  };

  it('is requested when recording has started, and released when the owner stops it', async () => {
    const calls: boolean[] = [];
    const { recorder } = setup(undefined, Date.now, (on) => calls.push(on));
    expect(calls).toEqual([]);
    await recorder.start();
    expect(calls).toEqual([true]);
    await recorder.stop();
    expect(calls).toEqual([true, false]);
  });

  it('is never requested when the microphone is refused', async () => {
    const calls: boolean[] = [];
    const denied = vi.fn(async () => {
      throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
    });
    const { recorder } = setup(denied, Date.now, (on) => calls.push(on));
    await expect(recorder.start()).rejects.toMatchObject({ reason: 'denied' });
    expect(calls).toEqual([]);
  });

  it('is requested once for a second start while recording', async () => {
    const calls: boolean[] = [];
    const { recorder } = setup(undefined, Date.now, (on) => calls.push(on));
    await recorder.start();
    await recorder.start();
    expect(calls).toEqual([true]);
  });

  it('is released when the app goes to the background', async () => {
    const calls: boolean[] = [];
    const { recorder, goBackground } = setup(undefined, Date.now, (on) => calls.push(on));
    await recorder.start();
    goBackground();
    expect(calls).toEqual([true, false]);
  });

  it('is released when the ten-minute limit ends the recording', async () => {
    const calls: boolean[] = [];
    const { recorder, fireLimit } = setup(undefined, Date.now, (on) => calls.push(on));
    await recorder.start();
    fireLimit();
    expect(calls).toEqual([true, false]);
  });

  it('is released when the microphone is taken (a call, another app), once', async () => {
    const calls: boolean[] = [];
    const t = track();
    const gum = vi.fn(async () => ({ getTracks: () => [t] }) as unknown as MediaStream);
    const { recorder } = setup(gum, Date.now, (on) => calls.push(on));
    await recorder.start();
    t.onended?.();
    t.onended?.();
    expect(calls).toEqual([true, false]);
  });

  it('is not needed to record: a recorder with no way to keep awake still records and stops', async () => {
    const { recorder } = setup();
    await recorder.start();
    await expect(recorder.stop()).resolves.toMatchObject({ seconds: expect.any(Number) });
  });
});
