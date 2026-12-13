import { describe, it, expect, vi } from 'vitest';
import { uploadLocalRecordings } from '../../src/capture/upload';
import { ApiError } from '../../src/api/client';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

function local(ids: string[]) {
  const store = new Map(ids.map((id) => [id, new Blob(['fictional audio'], { type: 'audio/webm' })]));
  const kept: string[] = [];
  return {
    store,
    kept,
    listLocal: vi.fn(async () => [...store.keys()]),
    loadLocal: vi.fn(async (id: string) => store.get(id) ?? null),
    deleteLocal: vi.fn(async (id: string) => void store.delete(id)),
    markReceived: vi.fn(async (id: string) => void (store.delete(id), kept.push(id))),
  };
}

describe('upload retry (US3 scenario 1, FR-012)', () => {
  it('uploads queued recordings without re-recording; keeps each for playback only after receipt', async () => {
    const l = local([A, B, C]);
    const queued = l.store.get(A);
    const uploadAudio = vi
      .fn()
      .mockResolvedValueOnce({ id: A, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' })
      .mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection.'))
      .mockRejectedValueOnce(new ApiError('CONFLICT', 'NONE', 409, 'Already handled.'));
    const r = await uploadLocalRecordings({ uploadAudio }, l);
    expect(uploadAudio).toHaveBeenNthCalledWith(1, A, queued);
    expect(r).toEqual({ uploaded: 1, remaining: 1 });
    expect([...l.store.keys()]).toEqual([B]); // B still queued
    expect(l.kept).toEqual([A]); // received: kept until saved or discarded
    expect(l.deleteLocal).toHaveBeenCalledWith(C); // already handled by the server: nothing to keep
  });

  it('skips unreadable files and reports nothing to do', async () => {
    const l = local([]);
    l.listLocal.mockResolvedValueOnce([A]);
    expect(await uploadLocalRecordings({ uploadAudio: vi.fn() }, l)).toEqual({ uploaded: 0, remaining: 0 });
  });
});

describe('upload retry through the same road as the Record screen (spec 007)', () => {
  it('delivers each queued recording, counts what went and what stayed, and deletes one the server already handled', async () => {
    const l = local([A, B, C]);
    const deliver = vi
      .fn()
      .mockResolvedValueOnce({ via: 'phone' })
      .mockRejectedValueOnce(new ApiError('NETWORK', 'RETRY', 0, 'No connection.'))
      .mockRejectedValueOnce(new ApiError('CONFLICT', 'NONE', 409, 'Already handled.'));
    const r = await uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver);
    expect(deliver.mock.calls.map((c) => c[0])).toEqual([A, B, C]);
    expect(r).toEqual({ uploaded: 1, remaining: 1 });
    expect(l.deleteLocal).toHaveBeenCalledWith(C);
    expect(l.markReceived).not.toHaveBeenCalled(); // delivery does that itself
  });
});

describe('one run at a time, in the order the recordings were queued (spec 007 FR-L15; convergence)', () => {
  it('shares the run already going when it is asked again (the app starting and then coming to the front), instead of working on the same recordings twice', async () => {
    const l = local([A, B]);
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const deliver = vi.fn(async (id: string) => (await gate, l.store.delete(id), { via: 'phone' }));
    const first = uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver);
    const second = uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver);
    open();
    expect(await first).toEqual(await second);
    expect(deliver.mock.calls.map((c) => c[0])).toEqual([A, B]); // once each, in the listed order
  });

  it('can run again once the first run is over', async () => {
    const l = local([A]);
    const deliver = vi.fn(async () => ({ via: 'phone' }));
    await uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver);
    await uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver);
    expect(deliver).toHaveBeenCalledTimes(2);
  });

  it('does not count a recording that was discarded while it was worked on as uploaded', async () => {
    const l = local([A, B]);
    const deliver = vi.fn().mockResolvedValueOnce({ via: 'discarded' }).mockResolvedValueOnce({ via: 'phone' });
    expect(await uploadLocalRecordings({ uploadAudio: vi.fn() }, l, deliver)).toEqual({ uploaded: 1, remaining: 0 });
  });
});

