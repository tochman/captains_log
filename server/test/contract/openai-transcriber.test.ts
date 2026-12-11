import { describe, it, expect, vi } from 'vitest';
import { createOpenAITranscriber, DEFAULT_TRANSCRIBE_MODEL } from '../../src/providers/openai/transcriber';

const AUDIO = new TextEncoder().encode('fictional audio bytes');

function transcriber(responses: Array<[number, unknown, Record<string, string>?]>, o: { model?: string; baseUrl?: string } = {}) {
  const fetchImpl = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => {
    const [status, body, headers] = responses.shift()!;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  });
  return { fetchImpl, t: createOpenAITranscriber({ apiKey: 'sk-test-openai', fetchImpl, ...o }) };
}

const sent = (fetchImpl: ReturnType<typeof vi.fn>) => {
  const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
  return { url, headers: new Headers(init.headers), form: init.body as FormData, method: init.method };
};

describe('OpenAI transcriber (contract against mocked HTTP)', () => {
  it('uploads the recording as multipart form data and returns the text', async () => {
    const { t, fetchImpl } = transcriber([[200, { text: ' Jag gick till hamnen. ' }]]);
    await expect(t.transcribe({ operationId: 'op-1', audio: AUDIO, mimeType: 'audio/webm', languageHint: 'auto' })).resolves.toEqual({ text: 'Jag gick till hamnen.' });

    const { url, headers, form, method } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(headers.get('authorization')).toBe('Bearer sk-test-openai');
    expect(form.get('model')).toBe(DEFAULT_TRANSCRIBE_MODEL);
    expect(DEFAULT_TRANSCRIBE_MODEL).toBe('gpt-transcribe');
    expect(form.has('languages')).toBe(false); // "auto": let the model detect Swedish or English
    expect(form.has('language')).toBe(false);
    const file = form.get('file') as File;
    expect(file.name).toBe('recording.webm');
    expect(file.type).toBe('audio/webm');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(AUDIO);
    // Only the audio and transcription settings leave the server.
    expect([...form.keys()].sort()).toEqual(['file', 'model']);
  });

  it('sends a language hint as `languages[]` to gpt-transcribe (never both fields)', async () => {
    const { t, fetchImpl } = transcriber([[200, { text: 'Hej' }]]);
    await t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/webm;codecs=opus', languageHint: 'sv' });
    const { form } = sent(fetchImpl);
    expect(form.getAll('languages[]')).toEqual(['sv']);
    expect(form.has('language')).toBe(false);
    expect((form.get('file') as File).type).toBe('audio/webm');
  });

  it('passes a language hint and honours a configured older model and EU base URL', async () => {
    const { t, fetchImpl } = transcriber([[200, { text: 'Hej' }]], { model: 'whisper-1', baseUrl: 'https://eu.api.openai.com/v1/' });
    await t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/mp4', languageHint: 'sv' });
    const { url, form } = sent(fetchImpl);
    expect(url).toBe('https://eu.api.openai.com/v1/audio/transcriptions');
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('language')).toBe('sv');
    expect(form.has('languages[]')).toBe(false);
    expect((form.get('file') as File).name).toBe('recording.m4a');
  });

  it('names an unknown audio type .webm rather than guessing a codec', async () => {
    const { t, fetchImpl } = transcriber([[200, { text: 'x' }]]);
    await t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/x-unknown', languageHint: 'auto' });
    expect((sent(fetchImpl).form.get('file') as File).name).toBe('recording.webm');
  });

  it('returns empty text as empty so the pipeline can flag an empty recording', async () => {
    const { t } = transcriber([[200, { text: '  ' }]]);
    await expect(t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/webm', languageHint: 'auto' })).resolves.toEqual({ text: '' });
  });

  it('rejects a malformed success body', async () => {
    const { t } = transcriber([[200, { nope: true }]]);
    await expect(t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/webm', languageHint: 'auto' })).rejects.toMatchObject({ kind: 'UNKNOWN' });
  });

  it.each([
    [429, { error: { code: 'rate_limit_exceeded', message: 'ECHO fictional' } }, { 'retry-after': '3' }, 'TRANSIENT', 3_000],
    [429, { error: { code: 'rate_limit_exceeded', message: 'ECHO fictional' } }, {}, 'TRANSIENT', undefined],
    [429, { error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'ECHO fictional' } }, {}, 'QUOTA_EXHAUSTED', undefined],
    [429, { error: { code: 'credit_balance_exhausted', type: 'insufficient_quota', message: 'ECHO fictional' } }, {}, 'QUOTA_EXHAUSTED', undefined],
    [429, { error: { code: 'project_spend_limit_exceeded', message: 'ECHO fictional' } }, {}, 'QUOTA_EXHAUSTED', undefined],
    [429, { error: { code: 'organization_usage_limit_exceeded', message: 'ECHO fictional' } }, {}, 'QUOTA_EXHAUSTED', undefined],
    [500, { error: { message: 'ECHO fictional' } }, {}, 'TRANSIENT', undefined],
    [503, { error: { message: 'ECHO fictional' } }, {}, 'TRANSIENT', undefined],
    [401, { error: { message: 'ECHO fictional' } }, {}, 'UNKNOWN', undefined],
    [403, { error: { message: 'ECHO fictional' } }, {}, 'UNKNOWN', undefined],
    [400, { error: { message: 'ECHO fictional' } }, {}, 'UNKNOWN', undefined],
    [413, { error: { message: 'ECHO fictional' } }, {}, 'UNKNOWN', undefined],
  ])('maps HTTP %i (%o) to %s without leaking the body', async (status, body, headers, kind, retryAfterMs) => {
    const { t } = transcriber([[status, body, headers]]);
    const e = await t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/webm', languageHint: 'auto' }).catch((x) => x);
    expect(e).toMatchObject({ name: 'ProviderError', kind });
    expect(e.retryAfterMs).toBe(retryAfterMs);
    expect(String(e.message)).not.toMatch(/ECHO|fictional/);
  });

  it('treats a network failure as TRANSIENT', async () => {
    const t = createOpenAITranscriber({ apiKey: 'k', fetchImpl: async () => Promise.reject(new Error('offline fictional')) });
    const e = await t.transcribe({ operationId: 'op', audio: AUDIO, mimeType: 'audio/webm', languageHint: 'auto' }).catch((x) => x);
    expect(e).toMatchObject({ name: 'ProviderError', kind: 'TRANSIENT' });
  });
});
