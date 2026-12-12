const PAST_THE_END = 1e101;

/**
 * The length of a recording, in seconds, or null when it cannot be found out. MediaRecorder writes
 * WebM with no length in its header, so the player reports Infinity. Seeking far past the end makes
 * it read to the end and work the length out, which is the one reliable way to get it.
 * Runs on a separate element, so the owner's playback is not disturbed.
 */
export function measureDuration(
  url: string,
  create: () => HTMLAudioElement = () => document.createElement('audio'),
  timeoutMs = 3000,
): Promise<number | null> {
  return new Promise((resolve) => {
    const el = create();
    const done = (length: number | null) => {
      clearTimeout(timer);
      el.onloadedmetadata = el.ontimeupdate = el.onerror = null;
      el.removeAttribute('src');
      resolve(length);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    el.preload = 'metadata';
    el.onerror = () => done(null);
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) return done(el.duration > 0 ? el.duration : null);
      el.ontimeupdate = () => {
        if (Number.isFinite(el.duration)) done(el.duration > 0 ? el.duration : null);
      };
      el.currentTime = PAST_THE_END;
    };
    el.src = url;
  });
}
