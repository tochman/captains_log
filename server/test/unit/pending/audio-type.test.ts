import { describe, it, expect } from 'vitest';
import { audioMimeType } from '../../../src/pending/audio-type';
import { buildTestServer } from '../../helpers/test-server';

const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]); // EBML header
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(8)]);

describe('the type of an uploaded recording (FR-013, contracts/http-api.md)', () => {
  it('is read from the audio itself: WebM or MP4, and WebM for anything else', () => {
    expect(audioMimeType(webm)).toBe('audio/webm');
    expect(audioMimeType(mp4)).toBe('audio/mp4');
    expect(audioMimeType(Buffer.from('not really audio'))).toBe('audio/webm');
    expect(audioMimeType(Buffer.alloc(0))).toBe('audio/webm');
  });

  it('is what the transcriber is told, so an MP4 upload is not sent as WebM', async () => {
    const s = await buildTestServer();
    const seen: string[] = [];
    const original = s.transcriber.transcribe.bind(s.transcriber);
    s.transcriber.transcribe = async (req) => {
      seen.push(req.mimeType);
      return original(req);
    };
    const put = (id: string, payload: Buffer, type: string) =>
      s.app.inject({ method: 'PUT', url: `/api/items/${id}/audio`, headers: { cookie: s.cookie, 'content-type': type }, payload });
    await put('ffffffff-ffff-4fff-8fff-fffffffffff1', mp4, 'audio/mp4');
    await s.pipeline.drain();
    await put('ffffffff-ffff-4fff-8fff-fffffffffff2', webm, 'audio/webm;codecs=opus');
    await s.pipeline.drain();
    expect(seen).toEqual(['audio/mp4', 'audio/webm']);
  });
});
