import { Directory, Filesystem } from '@capacitor/filesystem';

// App-private storage only (Directory.Data); kept until the server confirms receipt (FR-012).
const pathFor = (id: string) => `pending-audio/${id}.webm`;

export async function saveLocal(id: string, audio: Blob) {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  await Filesystem.writeFile({ path: pathFor(id), data: btoa(bin), directory: Directory.Data, recursive: true });
}

export async function loadLocal(id: string): Promise<Blob | null> {
  try {
    const { data } = await Filesystem.readFile({ path: pathFor(id), directory: Directory.Data });
    return new Blob([Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0))], { type: 'audio/webm' });
  } catch {
    return null;
  }
}

export async function deleteLocal(id: string) {
  await Filesystem.deleteFile({ path: pathFor(id), directory: Directory.Data }).catch(() => {
    // Already gone: nothing to delete.
  });
}
