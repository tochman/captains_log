import type { ApiClient } from '../api/client';

type Local = {
  listLocal: () => Promise<string[]>;
  loadLocal: (id: string) => Promise<Blob | null>;
  deleteLocal: (id: string) => Promise<void>;
};

/**
 * Upload recordings kept on the phone after a failed or interrupted upload, without re-recording
 * (US3 scenario 1). A copy is deleted only once the server confirms receipt, or answers that it
 * already handled that recording (409 on a tombstoned id).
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
    } catch (e) {
      if ((e as { code?: string }).code !== 'CONFLICT') {
        remaining++;
        continue;
      }
    }
    await local.deleteLocal(id);
  }
  return { uploaded, remaining };
}
