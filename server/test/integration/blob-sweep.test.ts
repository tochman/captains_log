import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTestServer } from '../helpers/test-server';

const ID = 'aeaeaeae-aeae-4eae-8eae-aeaeaeaeaeae';
const files = (dir: string) => readdirSync(join(dir, 'blobs')).filter((f) => f.endsWith('.bin'));

describe('retained material is swept up if a crash left it behind (FR-037, Constitution VII)', () => {
  it('removes the blobs of an item that was finished before they were deleted', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    expect(s.blobs.kinds(ID).sort()).toEqual(['COMPOSED', 'TRANSCRIPT']);
    s.pending.setStage(ID, 'DISCARDED'); // the process stopped here, before the blobs were pruned
    expect(files(s.dataDir)).toHaveLength(2);

    await s.pipeline.tick();
    expect(s.blobs.kinds(ID)).toEqual([]);
    expect(files(s.dataDir)).toEqual([]);
  });

  it('removes material that the item\'s stage no longer needs, and files that no record points at', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    const stray = join(s.dataDir, 'blobs', 'no-such-item.audio.bin');
    writeFileSync(stray, 'ciphertext of an upload whose record was never written');

    await s.pipeline.tick();
    expect(existsSync(stray)).toBe(false);
    expect(s.blobs.kinds(ID).sort()).toEqual(['COMPOSED', 'TRANSCRIPT']); // what the stage still needs stays
  });

  it('leaves the files of a live item alone', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    await s.pipeline.tick();
    expect(files(s.dataDir)).toHaveLength(2);
  });
});
