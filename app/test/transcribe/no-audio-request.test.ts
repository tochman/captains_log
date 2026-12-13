import { describe, it, expect, vi } from 'vitest';
import { createApiClient } from '../../src/api/client';
import { createDeliverer } from '../../src/transcribe/deliver';
import { createLocalTranscriber } from '../../src/transcribe/transcriber';
import type { TranscriptionSettings } from '../../src/transcribe/types';
import { createFakeEngine, engineError } from '../helpers/fake-engine';

// Every request the app really makes, recorded at the fetch level, so "no audio leaves the device" (spec 007 SC-002,
// quickstart V2) is checked against the wire and not against a mock of the client.
const ID = '11111111-1111-4111-8111-111111111111';
const on: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };
const audio = new Blob(['fictional audio bytes'], { type: 'audio/webm' });
const item = { id: ID, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE', transcribedBy: 'PHONE' };

function run(engine: Parameters<typeof createFakeEngine>[0], settings = on) {
  const requests: { method: string; url: string; type: string | null; body: unknown }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    requests.push({ method: init.method ?? 'GET', url, type: new Headers(init.headers).get('content-type'), body: init.body });
    return new Response(JSON.stringify(item), { status: 202, headers: { 'content-type': 'application/json' } });
  });
  const api = createApiClient('https://example.test', fetchImpl as unknown as typeof fetch);
  const kept = new Map<string, { text: string; language: 'sv' | 'en' }>();
  const deliver = createDeliverer({
    api,
    local: { markReceived: async () => {}, saveTranscript: async (id, t) => void kept.set(id, t), loadTranscript: async (id) => kept.get(id) ?? null, deleteTranscript: async () => {}, isQueued: async () => true },
    transcriber: createLocalTranscriber({ engine: createFakeEngine(engine).engine, settings: () => settings }),
    recordingPath: (id) => `pending-audio/${id}.webm`,
  });
  return { requests, deliver };
}

describe('what goes over the network (spec 007 SC-002, FR-L01)', () => {
  it('sends exactly one request when the device transcribes: the text and its language as JSON, no audio, no audio content type', async () => {
    const { requests, deliver } = run({ text: 'Fictional words.' });
    expect(await deliver(ID, audio)).toEqual({ via: 'phone' });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: 'PUT', url: `https://example.test/api/items/${ID}/transcript`, type: 'application/json' });
    expect(JSON.parse(requests[0]!.body as string)).toEqual({ text: 'Fictional words.', language: 'sv' });
    for (const r of requests) {
      expect(r.url).not.toMatch(/\/audio$/);
      expect(r.body instanceof Blob || r.body instanceof File).toBe(false);
      expect(r.type ?? '').not.toMatch(/^audio\//);
    }
  });

  it('uploads the recording, and only then, when the cloud has to do it', async () => {
    for (const [engine, settings] of [[{ detectError: engineError('engine') }, on], [{}, { ...on, localTranscription: 'cloud-only' as const }]] as const) {
      const { requests, deliver } = run(engine, settings);
      await deliver(ID, audio);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ method: 'PUT', url: `https://example.test/api/items/${ID}/audio` });
      expect(requests[0]!.body instanceof File).toBe(true);
    }
  });
});
