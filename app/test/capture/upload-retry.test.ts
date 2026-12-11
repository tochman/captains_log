import { describe, it, expect, vi } from 'vitest';
import { uploadLocalRecordings } from '../../src/capture/upload';
import { ApiError } from '../../src/api/client';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

function local(ids: string[]) {
  const store = new Map(ids.map((id) => [id, new Blob(['fictional audio'], { type: 'audio/webm' })]));
  return {
    store,
    listLocal: vi.fn(async () => [...store.keys()]),
    loadLocal: vi.fn(async (id: string) => store.get(id) ?? null),
    deleteLocal: vi.fn(async (id: string) => void store.delete(id)),
  };
}

describe('upload retry (US3 scenario 1, FR-012)', () => {
  it('uploads kept recordings without re-recording and deletes each only after receipt', async () => {
    const l = local([A, B, C]);
    const kept = l.store.get(A);
    const uploadAudio = vi
      .fn()
      .mockResolvedValueOnce({ id: A, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' })
      .mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection.'))
      .mockRejectedValueOnce(new ApiError('CONFLICT', 'NONE', 409, 'Already handled.'));
    const r = await uploadLocalRecordings({ uploadAudio }, l);
    expect(uploadAudio).toHaveBeenCalledTimes(3);
    expect(uploadAudio).toHaveBeenNthCalledWith(1, A, kept);
    expect(r).toEqual({ uploaded: 1, remaining: 1 });
    expect([...l.store.keys()]).toEqual([B]); // A received, C already handled by the server, B kept
  });

  it('skips unreadable files and reports nothing to do', async () => {
    const l = local([]);
    l.listLocal.mockResolvedValueOnce([A]);
    expect(await uploadLocalRecordings({ uploadAudio: vi.fn() }, l)).toEqual({ uploaded: 0, remaining: 0 });
  });
});
