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
}

export interface RecorderDeps {
  getUserMedia: (c: MediaStreamConstraints) => Promise<MediaStream>;
  createMediaRecorder: (s: MediaStream) => MediaRecorder;
  /** Subscribe to the app going to the background; returns an unsubscribe. */
  onAppBackground: (cb: () => void) => () => void;
  setTimer: (cb: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
}

const REASONS: Record<string, RecorderFailure> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'unavailable',
  NotReadableError: 'unavailable',
};

export function createRecorder(deps: RecorderDeps) {
  const handlers: { interrupted?: () => void; limit?: (r: Recording) => void } = {};
  let active: { mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: unknown; unsubscribe: () => void } | null = null;

  function end() {
    const a = active!;
    active = null;
    deps.clearTimer(a.timer);
    a.unsubscribe();
    a.stream.getTracks().forEach((t) => t.stop());
    return a;
  }

  function stop(): Promise<Recording> {
    if (!active) return Promise.reject(new Error('not recording'));
    const a = end();
    return new Promise((resolve) => {
      a.mr.onstop = () => resolve({ id: crypto.randomUUID(), audio: new Blob(a.chunks, { type: a.mr.mimeType }) });
      a.mr.stop();
    });
  }

  return {
    state: () => (active ? ('recording' as const) : ('idle' as const)),
    on<E extends keyof typeof handlers>(event: E, cb: NonNullable<(typeof handlers)[E]>) {
      handlers[event] = cb;
    },
    /** The microphone is requested here, on the first record press, never earlier (FR-009). */
    async start() {
      let stream: MediaStream;
      try {
        stream = await deps.getUserMedia({ audio: true });
      } catch (e) {
        throw new RecorderError(REASONS[(e as Error).name] ?? 'failed');
      }
      const mr = deps.createMediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      active = {
        mr,
        stream,
        chunks,
        timer: deps.setTimer(() => void stop().then((r) => handlers.limit?.(r)), RECORDING_LIMIT_MS),
        // Backgrounding mid-recording discards the partial audio; it is never reported as captured.
        unsubscribe: deps.onAppBackground(() => {
          if (!active) return;
          const a = end();
          a.mr.onstop = null;
          a.mr.stop();
          handlers.interrupted?.();
        }),
      };
      mr.start();
    },
    stop,
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
