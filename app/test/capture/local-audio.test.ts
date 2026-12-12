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
      if (!files.delete(path)) throw new Error('missing');
    }),
    rename: vi.fn(async ({ from, to, directory, toDirectory }) => {
      expect([directory, toDirectory]).toEqual(['DATA', 'DATA']);
      if (!files.has(from)) throw new Error('missing');
      files.set(to, files.get(from)!);
      files.delete(from);
    }),
    mkdir: vi.fn(async () => {}),
    readdir: vi.fn(async ({ path }) => {
      const names = [...files.keys()].filter((k) => k.startsWith(`${path}/`)).map((k) => ({ name: k.slice(path.length + 1) }));
      if (!names.length) throw new Error('no dir');
      return { files: names };
    }),
  },
}));

const { saveLocal, loadLocal, deleteLocal, listLocal, markReceived, listKept, pruneKept, holdLocal, listHeld, saveTranscript, loadTranscript, queuedRecordingPath } = await import('../../src/capture/local-audio');

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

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

  it('lists ids still waiting for upload, or none when the folder is missing', async () => {
    expect(await listLocal()).toEqual([]);
    await saveLocal(ID, new Blob(['x']));
    files.set('pending-audio/junk.txt', '');
    expect(await listLocal()).toEqual([ID]);
  });
});

describe('kept for playback until saved or discarded (owner decision 2026-12-11)', () => {
  beforeEach(() => files.clear());

  it('after receipt the copy is no longer queued for upload but can still be played', async () => {
    await saveLocal(ID, new Blob(['fictional audio'], { type: 'audio/webm' }));
    await markReceived(ID);
    expect(await listLocal()).toEqual([]);
    expect(await listKept()).toEqual([ID]);
    expect(await (await loadLocal(ID))!.text()).toBe('fictional audio');
    await expect(markReceived(OTHER)).resolves.toBeUndefined(); // nothing to move
  });

  it('deleting removes the kept copy too', async () => {
    await saveLocal(ID, new Blob(['x']));
    await markReceived(ID);
    await deleteLocal(ID);
    expect(files.size).toBe(0);
  });

  it('prunes kept copies of entries the server no longer has (saved, discarded or expired), never unsent ones', async () => {
    await saveLocal(ID, new Blob(['x']));
    await markReceived(ID);
    await saveLocal(OTHER, new Blob(['y']));
    await markReceived(OTHER);
    const unsent = '33333333-3333-4333-8333-333333333333';
    await saveLocal(unsent, new Blob(['z']));
    await pruneKept([OTHER]);
    expect(await listKept()).toEqual([OTHER]);
    expect(await listLocal()).toEqual([unsent]);
  });
});

describe('stopped but not yet submitted (T133, T143)', () => {
  beforeEach(() => files.clear());

  it('is written to storage at stop, in a folder that is never uploaded on its own', async () => {
    await holdLocal(ID, new Blob(['fictional audio'], { type: 'audio/webm' }));
    expect([...files.keys()]).toEqual([`held-audio/${ID}.webm`]);
    expect(await listHeld()).toEqual([ID]);
    expect(await listLocal()).toEqual([]); // the upload queue is not touched: submitting is the owner's choice
    expect(await (await loadLocal(ID))!.text()).toBe('fictional audio'); // and it can be played
  });

  it('moves to the upload queue when the owner submits it', async () => {
    await holdLocal(ID, new Blob(['x']));
    await saveLocal(ID, new Blob(['x']));
    expect(await listHeld()).toEqual([]);
    expect(await listLocal()).toEqual([ID]);
  });

  it('is deleted with the recording when the owner discards it', async () => {
    await holdLocal(ID, new Blob(['x']));
    await deleteLocal(ID);
    expect(files.size).toBe(0);
  });

  it('lists none when the folder is missing', async () => {
    expect(await listHeld()).toEqual([]);
  });
});

describe('a transcript kept until the server has it (spec 007)', () => {
  beforeEach(() => files.clear());

  it('is kept only in app-private storage, so a failed upload sends the text again without transcribing again', async () => {
    await saveTranscript(ID, { text: 'Fictional words, with åäö.', language: 'sv' });
    expect([...files.keys()]).toEqual([`pending-transcript/${ID}.json`]);
    expect(await loadTranscript(ID)).toEqual({ text: 'Fictional words, with åäö.', language: 'sv' });
    expect(await loadTranscript(OTHER)).toBeNull();
  });

  it('is deleted with the recording, and once the server has the recording', async () => {
    await saveLocal(ID, new Blob(['fictional audio']));
    await saveTranscript(ID, { text: 'Fictional words.', language: 'en' });
    await markReceived(ID);
    expect(await loadTranscript(ID)).toBeNull();
    await saveTranscript(OTHER, { text: 'Fictional words.', language: 'en' });
    await deleteLocal(OTHER);
    expect(await loadTranscript(OTHER)).toBeNull();
  });

  it('ignores a damaged file, as if there were no transcript', async () => {
    files.set(`pending-transcript/${ID}.json`, btoa('not json'));
    expect(await loadTranscript(ID)).toBeNull();
  });
});

describe('where the speech engine finds a recording (spec 007)', () => {
  beforeEach(() => files.clear());
  it('is the queued recording\'s own path, which exists once it has been queued', async () => {
    await saveLocal(ID, new Blob(['fictional audio']));
    expect(queuedRecordingPath(ID)).toBe(`pending-audio/${ID}.webm`);
    expect(files.has(queuedRecordingPath(ID))).toBe(true);
  });
});

