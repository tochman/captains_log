import { ProviderError } from '../../errors';
import type { Transcriber } from '../../processing/ports';

export const DEFAULT_TRANSCRIBE_MODEL = 'gpt-transcribe';
// 429 codes that need owner action (billing or spend limits) rather than a retry.
const QUOTA_CODES = new Set(['insufficient_quota', 'credit_balance_exhausted', 'organization_spend_limit_exceeded', 'project_spend_limit_exceeded', 'api_key_spend_limit_exceeded', 'organization_usage_limit_exceeded']);
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const EXTENSIONS: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * OpenAI adapter for the Transcriber port (D5), over plain HTTPS. Sends only the audio and the
 * transcription settings. Vendor response bodies never reach errors or logs (FR-043).
 */
export function createOpenAITranscriber(o: { apiKey: string; model?: string; baseUrl?: string; fetchImpl?: FetchLike }): Transcriber {
  const fetchImpl = o.fetchImpl ?? ((u, i) => fetch(u, i));
  const url = `${(o.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')}/audio/transcriptions`;

  return {
    async transcribe({ audio, mimeType, languageHint }) {
      const type = mimeType.split(';')[0]!.trim();
      const form = new FormData();
      form.set('file', new File([new Uint8Array(audio)], `recording.${EXTENSIONS[type] ?? 'webm'}`, { type }));
      const model = o.model ?? DEFAULT_TRANSCRIBE_MODEL;
      form.set('model', model);
      // gpt-transcribe takes a `languages` array instead of `language`; never send both.
      if (languageHint !== 'auto') form.set(model === 'gpt-transcribe' ? 'languages[]' : 'language', languageHint);

      let res: Response;
      try {
        res = await fetchImpl(url, { method: 'POST', headers: { authorization: `Bearer ${o.apiKey}` }, body: form });
      } catch {
        throw new ProviderError('TRANSIENT');
      }
      const body = (await res.json().catch(() => null)) as { text?: unknown; error?: { code?: unknown; type?: unknown } } | null;
      if (res.ok) {
        if (typeof body?.text !== 'string') throw new ProviderError('UNKNOWN');
        return { text: body.text.trim() };
      }
      if (res.status === 429) {
        // OpenAI uses 429 both for rate limits (retry) and for an exhausted quota (owner action).
        if (QUOTA_CODES.has(String(body?.error?.code)) || body?.error?.type === 'insufficient_quota') throw new ProviderError('QUOTA_EXHAUSTED');
        const seconds = Number(res.headers.get('retry-after'));
        throw new ProviderError('TRANSIENT', Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined);
      }
      if (res.status >= 500) throw new ProviderError('TRANSIENT');
      throw new ProviderError('UNKNOWN');
    },
  };
}
