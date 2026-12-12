const KEY = 'cl-transcription-offered';
type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** Whether the owner has already been asked about downloading the speech models: asked once, never nagged (spec 007 FR-L03). */
export function createOfferFlag(storage: Storage) {
  let seen = (() => {
    try {
      return storage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  })();
  return {
    seen: () => seen,
    markSeen() {
      seen = true;
      try {
        storage.setItem(KEY, '1');
      } catch {
        // Remembered for this session at least.
      }
    },
  };
}
export type OfferFlag = ReturnType<typeof createOfferFlag>;
