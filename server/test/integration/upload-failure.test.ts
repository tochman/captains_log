import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';

const ID = 'adadadad-adad-4dad-8dad-adadadadadad';
type Server = Awaited<ReturnType<typeof buildTestServer>>;
const put = (s: Server) =>
  s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });

describe('an upload whose audio could not be stored (FR-032, FR-012)', () => {
  it('leaves nothing behind, so the app\'s retry of the same id works', async () => {
    const s = await buildTestServer();
    const real = s.blobs.put.bind(s.blobs);
    s.blobs.put = () => {
      throw new Error('disk full');
    };
    expect((await put(s)).statusCode).toBe(500);
    expect(s.pending.get(ID)).toBeNull(); // no row waiting for audio that never arrived

    s.blobs.put = real;
    expect((await put(s)).statusCode).toBe(202);
    await s.pipeline.drain();
    expect(s.pending.get(ID)!.stage).toBe('READY_FOR_REVIEW');
  });

  it('fills in the audio when an earlier attempt left the entry without it', async () => {
    const s = await buildTestServer();
    s.pending.create(ID); // what a crash between the row and the audio would have left
    expect((await put(s)).statusCode).toBe(202);
    await s.pipeline.drain();
    expect(s.pending.get(ID)!.stage).toBe('READY_FOR_REVIEW');
  });
});
