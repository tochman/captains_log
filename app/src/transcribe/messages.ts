import { REQUIRED_BYTES } from './catalogue';
import type { DownloadFailure, ModelState } from './types';

/** Plain words for the speech-model downloads, shared by the offer and Settings (spec 007 FR-L03, FR-L04). */
export const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;
export const percent = (bytes: number, total: number) => Math.min(100, Math.round((bytes / total) * 100));

export const FAILURE: Record<DownloadFailure, (needed?: number) => string> = {
  space: (needed) => `Not enough free space: about ${mb(needed ?? REQUIRED_BYTES)} is needed. Free some space and try again.`,
  checksum: () => 'A downloaded file did not match what the app expects, so it was deleted and not used. Try again.',
  network: () => 'The download needs an unmetered Wi-Fi connection (or allow mobile data below).',
  cancelled: () => 'The download was cancelled.',
  unknown: () => 'The download did not finish. Please try again.',
};

export const stateWords = (m: ModelState): string => {
  switch (m.state) {
    case 'missing':
      return 'Not downloaded';
    case 'downloading':
      return `Downloading ${percent(m.bytes, m.total)}%`;
    case 'paused':
      return `Paused at ${percent(m.bytes, m.total)}%`;
    case 'verifying':
      return 'Checking the file…';
    case 'ready':
      return 'Ready';
    case 'failed':
      return m.reason === 'checksum' ? 'The file could not be used' : 'Download failed';
  }
};

/** Why this device cannot transcribe, in a sentence (the plugin says abi, api or memory). */
export const UNSUPPORTED: Record<'abi' | 'api' | 'memory', string> = {
  abi: "Transcribing on this device needs a 64-bit ARM processor with half-precision arithmetic, which this device does not have.",
  api: 'Transcribing on this device needs Android 8 or newer.',
  memory: 'This device does not have enough memory to transcribe on it.',
};
