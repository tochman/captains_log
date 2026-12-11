import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../../../src/db';
import { createVault } from '../../../src/crypto/vault';
import { createPendingStore } from '../../../src/pending/store';
import { createBlobStore, retainedKindsFor, AUDIO_MAX_BYTES, TEXT_MAX_BYTES } from '../../../src/pending/blobs';

const ID = '44444444-4444-4444-8444-444444444444';
const enc = (s: string) => new TextEncoder().encode(s);

function setup() {
  const db = openDb(':memory:');
  createPendingStore(db, () => new Date('2026-12-11T10:00:00Z'), { graceDays: 7 }).create(ID);
  const dir = mkdtempSync(join(tmpdir(), 'cl-blobs-'));
  return { dir, blobs: createBlobStore(db, createVault(Buffer.alloc(32, 3)), dir) };
}

describe('retained blobs (data-model.md RetainedBlob)', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => (s = setup()));

  it('stores only ciphertext on disk and round-trips', () => {
    s.blobs.put(ID, 'TRANSCRIPT', enc('fictional words about a lighthouse'));
    const files = readdirSync(s.dir);
    expect(files).toHaveLength(1);
    expect(readFileSync(join(s.dir, files[0]!)).includes(Buffer.from('lighthouse'))).toBe(false);
    expect(new TextDecoder().decode(s.blobs.get(ID, 'TRANSCRIPT')!)).toContain('lighthouse');
    expect(s.blobs.get(ID, 'AUDIO')).toBeNull();
  });

  it('enforces size limits per kind', () => {
    expect(() => s.blobs.put(ID, 'AUDIO', new Uint8Array(AUDIO_MAX_BYTES + 1))).toThrow(/too large/);
    expect(() => s.blobs.put(ID, 'COMPOSED', new Uint8Array(TEXT_MAX_BYTES + 1))).toThrow(/too large/);
  });

  it('prune keeps exactly the kinds each stage needs (FR-037)', () => {
    for (const k of ['AUDIO', 'TRANSCRIPT', 'COMPOSED', 'APPROVED'] as const) s.blobs.put(ID, k, enc(k));
    s.blobs.prune(ID, 'READY_FOR_REVIEW');
    expect(s.blobs.kinds(ID).sort()).toEqual(['COMPOSED', 'TRANSCRIPT']);
    s.blobs.prune(ID, 'SAVED');
    expect(s.blobs.kinds(ID)).toEqual([]);
    expect(readdirSync(s.dir)).toEqual([]);
  });

  it('documents the retained kinds per stage', () => {
    expect(retainedKindsFor('AWAITING_TRANSCRIPTION')).toEqual(['AUDIO']);
    expect(retainedKindsFor('TRANSCRIPTION_NEEDS_ACTION')).toEqual(['AUDIO']);
    expect(retainedKindsFor('COMPOSITION_NEEDS_ACTION')).toEqual(['TRANSCRIPT']);
    expect(retainedKindsFor('SAVE_NEEDS_ACTION')).toEqual(['APPROVED']);
    expect(retainedKindsFor('EXPIRED')).toEqual([]);
  });

  it('replaces a blob of the same kind instead of duplicating it', () => {
    s.blobs.put(ID, 'APPROVED', enc('one'));
    s.blobs.put(ID, 'APPROVED', enc('two'));
    expect(new TextDecoder().decode(s.blobs.get(ID, 'APPROVED')!)).toBe('two');
    expect(readdirSync(s.dir)).toHaveLength(1);
  });
});
