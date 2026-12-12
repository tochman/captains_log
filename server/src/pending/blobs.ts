import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PendingStage } from '@captains-log/shared';
import type { Db } from '../db';
import type { Vault } from '../crypto/vault';

export type BlobKind = 'AUDIO' | 'TRANSCRIPT' | 'COMPOSED' | 'APPROVED';
export const AUDIO_MAX_BYTES = 25 * 1024 * 1024;
export const TEXT_MAX_BYTES = 100 * 1024;

/** data-model.md § Retained material by stage (FR-037). */
const RETAINED: Record<PendingStage, BlobKind[]> = {
  AWAITING_TRANSCRIPTION: ['AUDIO'],
  TRANSCRIPTION_NEEDS_ACTION: ['AUDIO'],
  AWAITING_COMPOSITION: ['TRANSCRIPT'],
  COMPOSITION_NEEDS_ACTION: ['TRANSCRIPT'],
  READY_FOR_REVIEW: ['TRANSCRIPT', 'COMPOSED'],
  AWAITING_SAVE: ['APPROVED'],
  SAVE_NEEDS_ACTION: ['APPROVED'],
  SAVED: [],
  DISCARDED: [],
  EXPIRED: [],
};
export const retainedKindsFor = (stage: PendingStage) => RETAINED[stage];

/** RetainedBlob.pendingItemId / kind / path / sizeBytes — ciphertext files, AAD = item id. */
export function createBlobStore(db: Db, vault: Vault, dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const pathFor = (id: string, kind: BlobKind) => join(dir, `${id}.${kind.toLowerCase()}.bin`);
  const kinds = (id: string) =>
    (db.prepare('SELECT kind FROM retained_blobs WHERE pending_item_id = ?').all(id) as { kind: BlobKind }[]).map((r) => r.kind);

  function remove(id: string, kind: BlobKind) {
    rmSync(pathFor(id, kind), { force: true });
    db.prepare('DELETE FROM retained_blobs WHERE pending_item_id = ? AND kind = ?').run(id, kind);
  }

  return {
    kinds,
    put(id: string, kind: BlobKind, bytes: Uint8Array) {
      const max = kind === 'AUDIO' ? AUDIO_MAX_BYTES : TEXT_MAX_BYTES;
      if (bytes.length > max) throw new Error(`${kind} too large`);
      const path = pathFor(id, kind);
      writeFileSync(path, vault.seal(bytes, id), { mode: 0o600 });
      db.prepare(
        `INSERT INTO retained_blobs (pending_item_id, kind, path, size_bytes) VALUES (?, ?, ?, ?)
         ON CONFLICT (pending_item_id, kind) DO UPDATE SET path = excluded.path, size_bytes = excluded.size_bytes`,
      ).run(id, kind, path, bytes.length);
    },
    get(id: string, kind: BlobKind): Uint8Array | null {
      if (!kinds(id).includes(kind)) return null;
      return vault.open(readFileSync(pathFor(id, kind)), id);
    },
    /** Delete every blob the stage no longer needs. */
    prune(id: string, stage: PendingStage) {
      for (const k of kinds(id)) if (!RETAINED[stage].includes(k)) remove(id, k);
    },
    /**
     * Catch up after a crash between a stage change and the deletion that goes with it: remove
     * material the item's stage no longer needs (or that has no item), and ciphertext files that no
     * record points at (a crash between writing the file and recording it).
     */
    sweep() {
      const rows = db
        .prepare('SELECT b.pending_item_id AS id, b.kind AS kind, b.path AS path, p.stage AS stage FROM retained_blobs b LEFT JOIN pending_items p ON p.id = b.pending_item_id')
        .all() as { id: string; kind: BlobKind; path: string; stage: PendingStage | null }[];
      let removed = 0;
      for (const r of rows) {
        if (r.stage === null || !RETAINED[r.stage].includes(r.kind)) {
          remove(r.id, r.kind);
          removed++;
        }
      }
      const known = new Set((db.prepare('SELECT path FROM retained_blobs').all() as { path: string }[]).map((r) => r.path));
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (name.endsWith('.bin') && !known.has(path)) {
          rmSync(path, { force: true });
          removed++;
        }
      }
      return removed;
    },
  };
}

export type BlobStore = ReturnType<typeof createBlobStore>;
