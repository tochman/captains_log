import { describe, it, expect, vi, beforeEach } from 'vitest';

const files = new Map<string, string>();
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' },
  Filesystem: {
    writeFile: vi.fn(async ({ path, data, directory }) => {
      expect(directory).toBe('DATA');
      files.set(path, data);
      return { uri: path };
    }),
    readFile: vi.fn(async ({ path }) => {
      if (!files.has(path)) throw new Error('missing');
      return { data: files.get(path) };
    }),
    deleteFile: vi.fn(async ({ path }) => {
      files.delete(path);
    }),
  },
}));

const { saveLocal, loadLocal, deleteLocal } = await import('../../src/capture/local-audio');

const ID = '11111111-1111-4111-8111-111111111111';

describe('local pending audio (FR-012)', () => {
  beforeEach(() => files.clear());

  it('keeps audio only in app-private Directory.Data until receipt', async () => {
    await saveLocal(ID, new Blob(['fictional audio'], { type: 'audio/webm' }));
    expect([...files.keys()]).toEqual([`pending-audio/${ID}.webm`]);
    const back = await loadLocal(ID);
    expect(await back!.text()).toBe('fictional audio');
    expect(back!.type).toBe('audio/webm');
  });

  it('deletes the local copy and tolerates a missing file', async () => {
    await saveLocal(ID, new Blob(['x'], { type: 'audio/webm' }));
    await deleteLocal(ID);
    expect(files.size).toBe(0);
    expect(await loadLocal(ID)).toBeNull();
    await expect(deleteLocal(ID)).resolves.toBeUndefined();
  });
});

describe('listing kept recordings', () => {
  it('lists ids of recordings still on the phone, or none when the folder is missing', async () => {
    const { Filesystem } = await import('@capacitor/filesystem');
    const { listLocal } = await import('../../src/capture/local-audio');
    (Filesystem as unknown as { readdir: unknown }).readdir = vi.fn(async () => ({ files: [{ name: `${ID}.webm` }, { name: 'junk.txt' }] }));
    expect(await listLocal()).toEqual([ID]);
    (Filesystem as unknown as { readdir: unknown }).readdir = vi.fn(async () => Promise.reject(new Error('no dir')));
    expect(await listLocal()).toEqual([]);
  });
});
