import { describe, it, expect, vi } from 'vitest';
import { createAnthropicComposer } from '../../src/providers/anthropic/composer';
import { COMPOSITION_INSTRUCTIONS } from '../../src/processing/composition';

const TRANSCRIPT = 'fictional dictation: i walked walked to the [harbour] today';

function message(text: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text }],
    stop_reason: 'end_turn',
    stop_details: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    ...extra,
  };
}

function composer(responses: Array<[number, unknown, Record<string, string>?]>, model?: string) {
  const fetchImpl = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => {
    const [status, body, headers] = responses.shift()!;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  });
  return { fetchImpl, c: createAnthropicComposer({ apiKey: 'sk-test-key', model, fetchImpl, maxRetries: 0 }) };
}

const sent = (fetchImpl: ReturnType<typeof vi.fn>) => {
  const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
  return { url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)) };
};

describe('Anthropic composer (contract against mocked HTTP)', () => {
  it('sends only the fixed instructions and the transcript, and parses uncertain markers', async () => {
    const { c, fetchImpl } = composer([[200, message('I walked to the [?harbour] today.')]]);
    const r = await c.compose({ operationId: 'op-1', transcript: TRANSCRIPT, locale: 'auto' });
    expect(r).toEqual({ text: 'I walked to the harbour today.', uncertainSpans: [{ start: 16, end: 23 }] });

    const { url, headers, body } = sent(fetchImpl);
    expect(new URL(url).origin + new URL(url).pathname).toBe('https://api.anthropic.com/v1/messages');
    expect(headers.get('authorization')).toBe('Bearer sk-test-key');
    expect(headers.get('anthropic-version')).toBe('2026-10-21');
    for (const k of ['temperature', 'top_p', 'top_k']) expect(body).not.toHaveProperty(k);
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.system).toBe(COMPOSITION_INSTRUCTIONS);
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe('user');
    // The transcript is wrapped as data, never sent as instructions; nothing else from the journal.
    expect(body.messages[0].content).toBe(`<transcript>\n${TRANSCRIPT}\n</transcript>`);
    expect(JSON.stringify(body)).not.toContain('op-1');
    // An explicit, non-Covered fallback model keeps data handling predictable (no 30-day-retention models).
    expect(body.fallbacks).toEqual([{ model: 'claude-opus-4-8' }]);
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
  });

  it('uses a configured model and leaves out fallbacks where that model has none', async () => {
    const { c, fetchImpl } = composer([[200, message('Ok.')]], 'claude-haiku-5-5');
    await c.compose({ operationId: 'op', transcript: 'ok', locale: 'auto' });
    const { body, headers } = sent(fetchImpl);
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body).not.toHaveProperty('fallbacks');
    expect(headers.get('anthropic-beta')).toBeNull();
  });

  it('falls back from Sonnet 5.5 only to Sonnet 5', async () => {
    const { c, fetchImpl } = composer([[200, message('Ok.')]], 'claude-sonnet-5-5');
    await c.compose({ operationId: 'op', transcript: 'ok', locale: 'auto' });
    expect(sent(fetchImpl).body.fallbacks).toEqual([{ model: 'claude-sonnet-5' }]);
  });

  it.each([
    ['refusal', { stop_reason: 'refusal', stop_details: { type: 'refusal', category: null, explanation: 'x' } }],
    ['truncation', { stop_reason: 'max_tokens' }],
  ])('never returns partial text on %s', async (_n, extra) => {
    const { c } = composer([[200, message('Half an entr', extra)]]);
    await expect(c.compose({ operationId: 'op', transcript: 'x', locale: 'auto' })).rejects.toMatchObject({ kind: 'UNKNOWN' });
  });

  it('rejects an empty reply instead of saving nothing', async () => {
    const { c } = composer([[200, message('   ')]]);
    await expect(c.compose({ operationId: 'op', transcript: 'x', locale: 'auto' })).rejects.toMatchObject({ kind: 'UNKNOWN' });
  });

  it.each([
    [429, 'rate_limit_error', 'TRANSIENT', { 'retry-after': '12' }, 12_000],
    [429, 'rate_limit_error', 'TRANSIENT', {}, undefined],
    [529, 'overloaded_error', 'TRANSIENT', {}, undefined],
    [500, 'api_error', 'TRANSIENT', {}, undefined],
    [401, 'authentication_error', 'UNKNOWN', {}, undefined],
    [403, 'permission_error', 'UNKNOWN', {}, undefined],
    [400, 'invalid_request_error', 'UNKNOWN', {}, undefined],
    [402, 'billing_error', 'QUOTA_EXHAUSTED', {}, undefined],
  ])('maps HTTP %i to %s without leaking the response body', async (status, type, kind, headers, retryAfterMs) => {
    const { c } = composer([[status, { type: 'error', error: { type, message: 'ECHO fictional dictation' } }, headers]]);
    const e = await c.compose({ operationId: 'op', transcript: TRANSCRIPT, locale: 'auto' }).catch((x) => x);
    expect(e).toMatchObject({ name: 'ProviderError', kind });
    expect(e.retryAfterMs).toBe(retryAfterMs);
    expect(String(e.message)).not.toMatch(/ECHO|fictional/);
  });

  it('treats a network failure as TRANSIENT', async () => {
    const c = createAnthropicComposer({ apiKey: 'k', maxRetries: 0, fetchImpl: async () => Promise.reject(new Error('offline fictional')) });
    const e = await c.compose({ operationId: 'op', transcript: 'x', locale: 'auto' }).catch((x) => x);
    expect(e).toMatchObject({ name: 'ProviderError', kind: 'TRANSIENT' });
    expect(String(e.message)).not.toContain('fictional');
  });
});
