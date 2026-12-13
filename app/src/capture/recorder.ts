/** 10-minute recording limit (spec Edge Cases). */
export const RECORDING_LIMIT_MS = 10 * 60 * 1000;

export type RecorderFailure = 'denied' | 'unavailable' | 'failed';
export class RecorderError extends Error {
  constructor(readonly reason: RecorderFailure) {
    super(`recording could not start: ${reason}`);
  }
}

export interface Recording {
  /** PendingItem.id (UUID v4), generated when recording stops (FR-032). */
  id: string;
  audio: Blob;
  /** How long it was recorded: the WebM itself carries no length. */
  seconds: number;
}

export interface RecorderDeps {
  getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>;
  createMediaRecorder: (s: MediaStream) => MediaRecorder;
  /** Subscribe to the app going to the background; returns an unsubscribe. */
  onAppBackground: (cb: () => void) => () => void;
  setTimer: (cb: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
  /** Optional live level for the waveform; recording works without it. */
  /** Clock in milliseconds; Date.now unless a test supplies one. */
  now?: () => number;
  createLevelMeter?: (s: MediaStream) => { level(): number; close(): void };
  /** Keeps the screen on while a recording is in progress (US-0607): true when it starts, false whenever it ends. */
  keepAwake?: (on: boolean) => void;
}

const REASONS: Record<string, RecorderFailure> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'unavailable',
  NotReadableError: 'unavailable',
};

export function createRecorder(deps: RecorderDeps) {
  const now = deps.now ?? Date.now;
  const handlers: { interrupted?: () => void; limit?: (r: Recording) => void } = {};
  let active: {
    mr: MediaRecorder;
    stream: MediaStream;
    chunks: Blob[];
    timer: unknown;
    startedAt: number;
    unsubscribe: () => void;
    meter?: { level(): number; close(): void };
  } | null = null;

  function startMeter(stream: MediaStream) {
    try {
      return deps.createLevelMeter?.(stream);
    } catch {
      return undefined; // the waveform stays still; the recording is unaffected
    }
  }

  function end() {
    const a = active!;
    active = null;
    deps.clearTimer(a.timer);
    deps.keepAwake?.(false); // every way a recording ends comes through here
    a.unsubscribe();
    try {
      a.meter?.close();
    } catch {
      // A meter that is already dead must not lose the recording.
    }
    a.stream.getTracks().forEach((t) => t.stop());
    return a;
  }

  function stop(): Promise<Recording> {
    if (!active) return Promise.reject(new Error('not recording'));
    const a = end();
    const seconds = (now() - a.startedAt) / 1000;
    return new Promise((resolve) => {
      a.mr.onstop = () => resolve({ id: crypto.randomUUID(), audio: new Blob(a.chunks, { type: a.mr.mimeType }), seconds });
      a.mr.stop();
    });
  }

  return {
    state: () => (active ? ('recording' as const) : ('idle' as const)),
    /** Live microphone level, 0–1; 0 when not recording or no meter is available. */
    level: () => {
      try {
        return active?.meter?.level() ?? 0;
      } catch {
        return 0; // the waveform stops; the recording is unaffected (FR-009a)
      }
    },
    on<E extends keyof typeof handlers>(event: E, cb: NonNullable<(typeof handlers)[E]>) {
      handlers[event] = cb;
    },
    /** The microphone is requested here, on the first record press, never earlier (FR-009). */
    async start() {
      if (active) return; // already recording: a second stream would leak the first and break its timer
      let stream: MediaStream;
      try {
        stream = await deps.getUserMedia({ audio: true });
      } catch (e) {
        throw new RecorderError(REASONS[(e as Error).name] ?? 'failed');
      }
      const mr = deps.createMediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      // Anything that ends this recording other than the owner stopping it: never reported as captured (FR-010).
      const interrupt = () => {
        if (active?.mr !== mr) return; // already stopped or interrupted: one report only
        const a = end();
        a.mr.onstop = null;
        try {
          a.mr.stop();
        } catch {
          // Already inactive.
        }
        handlers.interrupted?.();
      };
      mr.onerror = interrupt;
      for (const track of stream.getTracks()) track.onended = interrupt; // the microphone was taken (a call, another app)
      active = {
        mr,
        stream,
        chunks,
        startedAt: now(),
        meter: startMeter(stream),
        timer: deps.setTimer(() => void stop().then((r) => handlers.limit?.(r)), RECORDING_LIMIT_MS),
        // Backgrounding mid-recording discards the partial audio; it is never reported as captured.
        unsubscribe: deps.onAppBackground(interrupt),
      };
      deps.keepAwake?.(true);
      mr.start();
    },
    stop,
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
