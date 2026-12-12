import { Directory, Filesystem } from '@capacitor/filesystem';

// App-private storage only (Directory.Data). Two folders:
// - pending-audio: not yet received by the server; uploaded again on the next try (FR-012).
// - held-audio: stopped but not yet submitted. Never uploaded on its own: submitting is the owner's
//   choice (FR-011), and a recording must survive the app being closed before that choice.
// - kept-audio: received, kept on the phone for playback until the entry is saved to Google Docs,
//   discarded, or no longer known to the server (owner decision 2026-12-11).
const PENDING = 'pending-audio';
const KEPT = 'kept-audio';
const HELD = 'held-audio';
const pathIn = (folder: string, id: string) => `${folder}/${id}.webm`;

export async function saveLocal(id: string, audio: Blob) {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  await Filesystem.writeFile({ path: pathIn(PENDING, id), data: btoa(bin), directory: Directory.Data, recursive: true });
  // Submitted: it is in the upload queue now, so the held copy goes.
  await Filesystem.deleteFile({ path: pathIn(HELD, id), directory: Directory.Data }).catch(() => {
    // Not held: nothing to remove.
  });
}

/** Write a recording that was just stopped, before the owner has chosen to submit or discard it. */
export async function holdLocal(id: string, audio: Blob) {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  await Filesystem.writeFile({ path: pathIn(HELD, id), data: btoa(bin), directory: Directory.Data, recursive: true });
}

async function read(path: string): Promise<Blob | null> {
  try {
    const { data } = await Filesystem.readFile({ path, directory: Directory.Data });
    return new Blob([Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0))], { type: 'audio/webm' });
  } catch {
    return null;
  }
}

/** The recording, whether still waiting for upload or kept for playback; null when not on the phone. */
export async function loadLocal(id: string): Promise<Blob | null> {
  return (await read(pathIn(PENDING, id))) ?? (await read(pathIn(KEPT, id))) ?? read(pathIn(HELD, id));
}

/** The server has the recording: stop queuing it for upload, keep it for playback. */
export async function markReceived(id: string) {
  await Filesystem.mkdir({ path: KEPT, directory: Directory.Data, recursive: true }).catch(() => {
    // Already there.
  });
  await Filesystem.rename({ from: pathIn(PENDING, id), to: pathIn(KEPT, id), directory: Directory.Data, toDirectory: Directory.Data }).catch(() => {
    // Not on the phone: nothing to keep.
  });
}

export async function deleteLocal(id: string) {
  for (const folder of [PENDING, KEPT, HELD]) {
    await Filesystem.deleteFile({ path: pathIn(folder, id), directory: Directory.Data }).catch(() => {
      // Already gone: nothing to delete.
    });
  }
}

async function list(folder: string): Promise<string[]> {
  try {
    const { files } = await Filesystem.readdir({ path: folder, directory: Directory.Data });
    return files.map((f) => f.name).filter((n) => n.endsWith('.webm')).map((n) => n.slice(0, -'.webm'.length));
  } catch {
    return []; // no folder yet: nothing kept
  }
}

/** IDs of recordings not yet received by the server. */
export const listLocal = () => list(PENDING);
/** IDs of recordings stopped but not yet submitted. */
export const listHeld = () => list(HELD);
/** IDs of received recordings kept for playback. */
export const listKept = () => list(KEPT);

/** Delete kept copies of entries the server no longer lists as pending. Unsent recordings are never touched. */
export async function pruneKept(pendingIds: string[]) {
  const keep = new Set(pendingIds);
  for (const id of await listKept()) {
    if (!keep.has(id)) await Filesystem.deleteFile({ path: pathIn(KEPT, id), directory: Directory.Data }).catch(() => {});
  }
}
