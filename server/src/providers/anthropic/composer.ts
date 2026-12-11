import Anthropic from '@anthropic-ai/sdk';
import { ProviderError } from '../../errors';
import { COMPOSITION_INSTRUCTIONS } from '../../processing/composition';
import { parseUncertainMarkers } from '../../processing/uncertain-markers';
import type { Composer } from '../../processing/ports';

export const DEFAULT_COMPOSE_MODEL = 'claude-opus-5-5';

// Server-side refusal fallback, named explicitly so a refused request never runs on a Covered
// (30-day-retention) model. Models not listed get no fallback; a refusal then needs the owner.
const FALLBACK_MODEL: Record<string, string> = {
  'claude-opus-5-5': 'claude-opus-4-8',
  'claude-opus-5': 'claude-opus-4-8',
  'claude-sonnet-5-5': 'claude-sonnet-5',
};
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

type FetchLike = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Claude adapter for the Composer port (D5). Sends only the fixed instructions and the
 * transcript (FR-016). Vendor error bodies never reach errors or logs (FR-043).
 */
export function createAnthropicComposer(o: { apiKey: string; model?: string; fetchImpl?: FetchLike; maxRetries?: number }): Composer {
  const model = o.model ?? DEFAULT_COMPOSE_MODEL;
  const fallback = FALLBACK_MODEL[model];
  // baseURL is pinned so a stray ANTHROPIC_BASE_URL in the environment cannot redirect journal text.
  const client = new Anthropic({ apiKey: o.apiKey, baseURL: 'https://api.anthropic.com', maxRetries: o.maxRetries ?? 2, ...(o.fetchImpl ? { fetch: o.fetchImpl } : {}) });

  return {
    async compose({ transcript }) {
      let res: Anthropic.Beta.BetaMessage;
      try {
        res = await client.beta.messages.create({
          model,
          max_tokens: 16_000,
          system: COMPOSITION_INSTRUCTIONS,
          messages: [{ role: 'user', content: `<transcript>\n${transcript}\n</transcript>` }],
          ...(fallback ? { betas: [FALLBACK_BETA], fallbacks: [{ model: fallback }] } : {}),
        });
      } catch (err) {
        throw toProviderError(err);
      }
      // A refusal or a cut-off reply must never become a proposed entry.
      if (res.stop_reason !== 'end_turn') throw new ProviderError('UNKNOWN');
      const raw = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
      const parsed = parseUncertainMarkers(raw);
      if (!parsed.text) throw new ProviderError('UNKNOWN');
      return parsed;
    },
  };
}

function toProviderError(err: unknown): ProviderError {
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError('TRANSIENT');
  if (err instanceof Anthropic.APIError) {
    const status = err.status ?? 0;
    if (status === 429) {
      const seconds = Number(err.headers?.get('retry-after'));
      return new ProviderError('TRANSIENT', Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined);
    }
    if (status === 402) return new ProviderError('QUOTA_EXHAUSTED');
    if (status >= 500) return new ProviderError('TRANSIENT');
  }
  // 400/401/403/404 and anything else: a server configuration problem, not the owner's Google access.
  return new ProviderError('UNKNOWN');
}
