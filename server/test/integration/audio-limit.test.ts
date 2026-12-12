import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { AUDIO_MAX_BYTES } from '../../src/pending/blobs';

describe('PUT /api/items/{id}/audio size limit (contracts/http-api.md: 25 MB)', () => {
  it('takes a recording of exactly the limit and refuses one byte more with a plain message', async () => {
    const s = await buildTestServer();
    const put = (id: string, size: number) =>
      s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.alloc(size, 1) });
    expect((await put('afafafaf-afaf-4faf-8faf-afafafafafa1', AUDIO_MAX_BYTES)).statusCode).toBe(202);
    const over = await put('afafafaf-afaf-4faf-8faf-afafafafafa2', AUDIO_MAX_BYTES + 1);
    expect(over.statusCode).toBe(413);
    expect(over.json().error).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    expect(s.pending.get('afafafaf-afaf-4faf-8faf-afafafafafa2')).toBeNull(); // nothing was kept
  });
});
