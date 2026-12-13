import type { TranscriptionSettings } from './types';

export const DEFAULT_SETTINGS: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };
const KEY = 'cl-transcription-settings';

type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The owner's transcription choices, kept on the device only (spec 007 FR-L04, FR-L12, FR-L14). */
export function createSettingsStore(storage: Storage) {
  const listeners = new Set<(s: TranscriptionSettings) => void>();

  function read(): TranscriptionSettings {
    try {
      const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as Record<string, unknown>;
      return {
        localTranscription: raw.localTranscription === 'cloud-only' ? 'cloud-only' : DEFAULT_SETTINGS.localTranscription,
        mobileData: typeof raw.mobileData === 'boolean' ? raw.mobileData : DEFAULT_SETTINGS.mobileData,
        betterSwedish: typeof raw.betterSwedish === 'boolean' ? raw.betterSwedish : DEFAULT_SETTINGS.betterSwedish,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  let current = read();
  return {
    get: () => current,
    set(change: Partial<TranscriptionSettings>) {
      current = { ...current, ...change };
      try {
        storage.setItem(KEY, JSON.stringify(current));
      } catch {
        // Kept for this session at least.
      }
      listeners.forEach((l) => l(current));
    },
    subscribe(cb: (s: TranscriptionSettings) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
  };
}

export type SettingsStore = ReturnType<typeof createSettingsStore>;
