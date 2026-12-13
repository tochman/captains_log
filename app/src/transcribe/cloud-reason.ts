import type { CloudReason } from './types';

const KEY = 'cl-cloud-reasons';
type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/**
 * Why the cloud transcribed an entry, kept on the phone by the delivery that did it so that every screen that opens the
 * entry's review can say so, not only the one that submitted it (spec 007 FR-L08). Only an id and a fixed reason word
 * are kept; no text. Forgotten when the entry is saved or discarded.
 */
export function createCloudReasons(storage: Storage) {
  const read = (): Record<string, CloudReason> => {
    try {
      const v = JSON.parse(storage.getItem(KEY) ?? '{}');
      return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, CloudReason>) => {
    try {
      storage.setItem(KEY, JSON.stringify(all));
    } catch {
      // The reason is a courtesy: nothing depends on it.
    }
  };
  return {
    get: (id: string): CloudReason | undefined => read()[id],
    set(id: string, reason: CloudReason) {
      write({ ...read(), [id]: reason });
    },
    clear(id: string) {
      const rest = read();
      delete rest[id];
      write(rest);
    },
  };
}
