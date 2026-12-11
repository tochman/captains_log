import { describe, it, expect } from 'vitest';
import { createFakeTranscriber } from '../../../src/providers/fake/transcriber';
import { createFakeComposer } from '../../../src/providers/fake/composer';

const audio = (s: string) => new TextEncoder().encode(s);
const input = (s: string) => ({ operationId: 'op', audio: audio(s), mimeType: 'audio/webm', languageHint: 'sv' as const });

describe('fake transcriber', () => {
  it('returns the synthetic spoken text', async () => {
    expect(await createFakeTranscriber().transcribe(input('  hello harbour '))).toEqual({ text: 'hello harbour' });
  });

  it('stt:transient:N fails N times with a retry hint, then succeeds', async () => {
    const t = createFakeTranscriber(['stt:transient:2', 'llm:quota']);
    await expect(t.transcribe(input('x'))).rejects.toMatchObject({ kind: 'TRANSIENT', retryAfterMs: 1000 });
    await expect(t.transcribe(input('x'))).rejects.toMatchObject({ kind: 'TRANSIENT' });
    await expect(t.transcribe(input('x'))).resolves.toEqual({ text: 'x' });
  });

  it('stt:quota always fails with QUOTA_EXHAUSTED; bare transient fails once', async () => {
    await expect(createFakeTranscriber(['stt:quota']).transcribe(input('x'))).rejects.toMatchObject({ kind: 'QUOTA_EXHAUSTED' });
    const once = createFakeTranscriber(['stt:transient']);
    await expect(once.transcribe(input('x'))).rejects.toMatchObject({ kind: 'TRANSIENT' });
    await expect(once.transcribe(input('x'))).resolves.toEqual({ text: 'x' });
  });
});

describe('fake composer', () => {
  const compose = (s: string, faults: string[] = []) =>
    createFakeComposer(faults).compose({ operationId: 'op', transcript: s, locale: 'sv-SE' });

  it('removes repeated words and capitalises without adding content', async () => {
    expect(await compose('i i went to the the harbour')).toEqual({ text: 'I went to the harbour', uncertainSpans: [] });
  });

  it('keeps uncertain passages and reports their spans', async () => {
    const r = await compose('met ??Lindqvist?? at the ??kiosk??');
    expect(r.text).toBe('Met Lindqvist at the kiosk');
    expect(r.uncertainSpans.map((s) => r.text.slice(s.start, s.end))).toEqual(['Lindqvist', 'kiosk']);
  });

  it('honours llm faults', async () => {
    await expect(compose('x', ['llm:transient:1'])).rejects.toMatchObject({ kind: 'TRANSIENT' });
    await expect(compose('x', ['llm:quota'])).rejects.toMatchObject({ kind: 'QUOTA_EXHAUSTED' });
  });
});
