export interface LevelMeter {
  /** Current loudness, 0 (silence) to 1. */
  level(): number;
  close(): void;
}

/**
 * Measures the microphone level with a Web Audio analyser so the waveform can follow the voice.
 * The stream is only analysed: it is never connected to the speakers and nothing is stored.
 */
export function createLevelMeter(stream: MediaStream, createContext: () => AudioContext = () => new AudioContext()): LevelMeter {
  const ctx = createContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  const source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);
  void ctx.resume?.().catch(() => {}); // Android WebView may create the context suspended
  const buf = new Uint8Array(analyser.fftSize);
  return {
    level() {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      return Math.min(1, Math.sqrt(rms) * 2); // speech RMS is small (≈0.05–0.2): a square root keeps normal talking visible
    },
    close() {
      source.disconnect();
      void ctx.close().catch(() => {});
    },
  };
}
