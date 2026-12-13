import type { ApiClient } from '../api/client';

type Local = {
  listLocal: () => Promise<string[]>;
  loadLocal: (id: string) => Promise<Blob | null>;
  deleteLocal: (id: string) => Promise<void>;
  markReceived: (id: string) => Promise<void>;
};

/**
 * Upload recordings kept on the phone after a failed or interrupted upload, without re-recording
 * (US3 scenario 1). Once the server confirms receipt the copy is kept for playback (not queued
 * again); when it answers that it already handled that recording (409 on a tombstoned id) it is deleted.
 */
async function run(
  api: Pick<ApiClient, 'uploadAudio'>,
  local: Local,
  /** The same road as the Record screen (spec 007): the phone first, the cloud if it cannot. It marks the recording received itself. */
  deliver?: (id: string, audio: Blob) => Promise<unknown>,
) {
  let uploaded = 0;
  let remaining = 0;
  for (const id of await local.listLocal()) {
    const audio = await local.loadLocal(id);
    if (!audio) continue;
    try {
      if (deliver) {
        const result = (await deliver(id, audio)) as { via?: string } | undefined;
        if (result?.via !== 'discarded') uploaded++;
      } else {
        await api.uploadAudio(id, audio);
        await local.markReceived(id);
        uploaded++;
      }
    } catch (e) {
      if ((e as { code?: string }).code === 'CONFLICT') await local.deleteLocal(id);
      else remaining++;
    }
  }
  return { uploaded, remaining };
}

let active: ReturnType<typeof run> | null = null;

/**
 * One run at a time: the app starting and then coming to the front must not work on the same recordings twice (spec 007
 * FR-L15), so a second ask shares the run already going. `listLocal` gives the oldest first.
 */
export function uploadLocalRecordings(api: Pick<ApiClient, 'uploadAudio'>, local: Local, deliver?: (id: string, audio: Blob) => Promise<unknown>) {
  if (!active) active = run(api, local, deliver).finally(() => (active = null));
  return active;
}
