// The on-device transcription layer (spec 007). Everything here is plain TypeScript behind ports,
// so the choice between the phone and the cloud is tested without Android.

export type ModelId = 'detect-tiny' | 'sv-kb-base' | 'sv-kb-small' | 'en-base';
export type ModelRole = 'detect' | 'sv' | 'sv-better' | 'en';
export type Language = 'sv' | 'en';

export type ModelState =
  | { state: 'missing' }
  | { state: 'downloading'; bytes: number; total: number }
  | { state: 'paused'; bytes: number; total: number }
  | { state: 'verifying' }
  | { state: 'ready' }
  | { state: 'failed'; reason: DownloadFailure };

export type DownloadFailure = 'space' | 'network' | 'checksum' | 'cancelled' | 'unknown';

export interface EngineStatus {
  /** False on a phone that cannot run the engine: not 64-bit ARM, too old, or too little memory. */
  supported: boolean;
  reason?: 'abi' | 'api' | 'memory';
  models: Record<ModelId, ModelState>;
  freeBytes: number;
}

/** What went wrong inside the engine, never with any text or path. */
export type EngineFailure = 'engine' | 'memory' | 'model';
export class EngineError extends Error {
  constructor(readonly reason: EngineFailure) {
    super(reason);
    this.name = 'EngineError';
  }
}

/** The native plugin, as the app sees it. The tests use a fake; Android implements it (contracts/plugin.md). */
export interface LocalEngine {
  status(): Promise<EngineStatus>;
  download(id: ModelId, o: { mobileData: boolean }): Promise<void>;
  cancel(id: ModelId): Promise<void>;
  remove(id: ModelId): Promise<void>;
  /** Probabilities of Swedish and English in the first 30 seconds. `recording` is a path inside the app's private files. */
  detectLanguage(recording: string, model: ModelId): Promise<{ sv: number; en: number }>;
  transcribe(recording: string, model: ModelId, language: Language, onProgress?: (fraction: number) => void): Promise<{ text: string }>;
  onDownloadProgress(cb: (e: { id: ModelId; bytes: number; total: number }) => void): () => void;
}

/** Why the cloud is used. The first three are the owner's setting or situation; the rest are failures to say so about. */
export type CloudReason = 'cloud-only' | 'no-model' | 'unsupported-device' | 'model-damaged' | 'engine-failed' | 'low-memory' | 'language' | 'empty' | 'server-refused';

export type Outcome = { route: 'phone'; text: string; language: Language } | { route: 'cloud'; reason: CloudReason };

export interface TranscriptionSettings {
  localTranscription: 'on' | 'cloud-only';
  /** Allow model downloads over mobile data. Off means Wi-Fi only. */
  mobileData: boolean;
  /** Use KB-Whisper small for Swedish when it is downloaded. */
  betterSwedish: boolean;
}

/** A download that did not complete, with the reason only (contracts/plugin.md). */
export class DownloadError extends Error {
  constructor(readonly reason: DownloadFailure) {
    super(reason);
    this.name = 'DownloadError';
  }
}
