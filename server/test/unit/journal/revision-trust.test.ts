import { describe, it, expect, vi } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDb } from '../../../src/db';
import { createRevisionTrust } from '../../../src/journal/revision-trust';

const NOW = new Date('2026-12-11T10:00:00Z');

function setup(meta: { modifiedTime?: string; modifiedByOwner: boolean | null }) {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'cl-trust-')), 's.sqlite'));
  const trust = createRevisionTrust(db, () => NOW);
  const getRevisionMetadata = vi.fn(async () => meta);
  return { trust, store: { getRevisionMetadata }, getRevisionMetadata };
}
const kind = (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.kind);

describe('revision trust (FR-040, FR-041)', () => {
  it('an unchanged revision proceeds without asking Google', async () => {
    const s = setup({ modifiedByOwner: false });
    expect(await kind(s.trust.check(s.store, 'd1', 'rev-1', 'rev-1'))).toBe('ok');
    expect(s.getRevisionMetadata).not.toHaveBeenCalled();
  });

  it('a revision that was never trusted is not taken on faith: Google is asked who changed it last (FR-041)', async () => {
    const byOwner = setup({ modifiedByOwner: true });
    expect(await kind(byOwner.trust.check(byOwner.store, 'd1', null, 'rev-9'))).toBe('ok');
    expect(byOwner.getRevisionMetadata).toHaveBeenCalledWith('d1');
    const byOther = setup({ modifiedByOwner: false });
    expect(await kind(byOther.trust.check(byOther.store, 'd1', null, 'rev-9'))).toBe('DOCUMENT_FLAGGED');
    const unknown = setup({ modifiedByOwner: null });
    expect(await kind(unknown.trust.check(unknown.store, 'd1', null, 'rev-9'))).toBe('DOCUMENT_FLAGGED');
  });

  it('a change by the owner proceeds', async () => {
    const s = setup({ modifiedTime: '2026-12-11T09:00:00Z', modifiedByOwner: true });
    expect(await kind(s.trust.check(s.store, 'd1', 'rev-1', 'rev-2'))).toBe('ok');
    expect(s.getRevisionMetadata).toHaveBeenCalledWith('d1');
    expect(s.trust.flags()).toEqual([]);
  });

  it.each([false, null])('modifiedByOwner=%s flags the document and pauses writes', async (by) => {
    const s = setup({ modifiedTime: '2026-12-11T09:00:00Z', modifiedByOwner: by });
    expect(await kind(s.trust.check(s.store, 'd1', 'rev-1', 'rev-2'))).toBe('DOCUMENT_FLAGGED');
    expect(s.trust.flags()).toEqual([
      { documentId: 'd1', flaggedAt: NOW.toISOString(), observedRevisionId: 'rev-2', modifiedTime: '2026-12-11T09:00:00Z', modifiedByOwner: by, historyMayBeIncomplete: true },
    ]);
    // Still paused on the next attempt, even if the revision now matches.
    expect(await kind(s.trust.check(s.store, 'd1', 'rev-2', 'rev-2'))).toBe('DOCUMENT_FLAGGED');
  });

  it('acknowledging clears the flag and returns the revision to trust', async () => {
    const s = setup({ modifiedByOwner: false });
    await kind(s.trust.check(s.store, 'd1', 'rev-1', 'rev-2'));
    expect(s.trust.acknowledge('d1')).toEqual({ observedRevisionId: 'rev-2' });
    expect(s.trust.flags()).toEqual([]);
    expect(await kind(s.trust.check(s.store, 'd1', 'rev-2', 'rev-2'))).toBe('ok');
    expect(s.trust.acknowledge('d1')).toBeNull();
    expect(s.trust.acknowledge('nope')).toBeNull();
  });
});
