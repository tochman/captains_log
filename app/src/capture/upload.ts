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
export async function uploadLocalRecordings(api: Pick<ApiClient, 'uploadAudio'>, local: Local) {
  let uploaded = 0;
  let remaining = 0;
  for (const id of await local.listLocal()) {
    const audio = await local.loadLocal(id);
    if (!audio) continue;
    try {
      await api.uploadAudio(id, audio);
      uploaded++;
      await local.markReceived(id);
    } catch (e) {
      if ((e as { code?: string }).code === 'CONFLICT') await local.deleteLocal(id);
      else remaining++;
    }
  }
  return { uploaded, remaining };
}
