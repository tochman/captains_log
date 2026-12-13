import {
  DiscardPreview,
  Flag,
  JournalIndex,
  PrivacyInfo,
  ErrorBody,
  ItemStatus,
  Me,
  PendingListItem,
  ReviewPayload,
  type Action,
} from '@captains-log/shared';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly action: Action,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Typed client for contracts/http-api.md. On Android, Capacitor's native HTTP layer handles
 * this fetch, so the HttpOnly session cookie lives in the native cookie store (research.md §R2).
 */
/** How long to wait before each new try of a read that found no network (owner, 2026-12-13: right after coming back from another app). */
export const NETWORK_RETRY_DELAYS_MS = [800, 2000];

export function createApiClient(
  baseUrl: string,
  fetchImpl: FetchLike = (u, i) => fetch(u, i),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
) {
  async function call<T>(
    path: string,
    parse: (v: unknown) => T,
    init: RequestInit = {},
  ): Promise<T> {
    // Only a read is tried again: a request that changes something may have arrived even though the answer did not.
    const isRead = (init.method ?? 'GET') === 'GET';
    let res: Response | undefined;
    for (let attempt = 0; !res; attempt++) {
      try {
        res = await fetchImpl(`${baseUrl}${path}`, { ...init, credentials: 'include' });
      } catch {
        // Just after the app comes back to the front the device may need a moment before the network answers.
        const wait = isRead ? NETWORK_RETRY_DELAYS_MS[attempt] : undefined;
        if (wait === undefined) throw new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.');
        await sleep(wait);
      }
    }
    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      const err = ErrorBody.safeParse(body);
      if (err.success)
        throw new ApiError(
          err.data.error.code,
          err.data.error.action,
          res.status,
          err.data.error.message,
        );
      throw new ApiError(
        'INTERNAL',
        'RETRY',
        res.status,
        'Something went wrong. Please try again.',
      );
    }
    return parse(body);
  }

  const json = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const none = () => undefined;

  return {
    me: () => call('/api/me', Me.parse),
    /** Exchanges the single-use App Link code; the server answers with the HttpOnly session cookie. */
    createSession: (code: string) => call('/api/auth/session', none, json('POST', { code })),
    signOut: () => call('/api/auth/signout', none, { method: 'POST' }),
    startGoogleConnect: () =>
      call('/api/google/connect/start', (v) => ({ url: String((v as { url: unknown }).url) }), {
        method: 'POST',
      }),
    disconnectGoogle: () =>
      call(
        '/api/google/connection',
        (v) => ({
          revokedAtGoogle:
            (v as { revokedAtGoogle?: boolean } | undefined)?.revokedAtGoogle ?? true,
        }),
        {
          method: 'DELETE',
        },
      ),
    listItems: () => call('/api/items', PendingListItem.array().parse),
    privacy: () => call('/api/privacy', PrivacyInfo.parse),
    flags: () => call('/api/flags', Flag.array().parse),
    /** The journal by year and month (specs/005-journal-index). Metadata and links only. */
    journalIndex: () => call('/api/journal/index', JournalIndex.parse),
    acknowledgeFlag: (documentId: string) =>
      call(`/api/flags/${encodeURIComponent(documentId)}/acknowledge`, none, { method: 'POST' }),
    retry: (id: string) => call(`/api/items/${id}/retry`, ItemStatus.parse, { method: 'POST' }),
    discardPreview: (id: string) => call(`/api/items/${id}/discard-preview`, DiscardPreview.parse),
    getItem: (id: string) => call(`/api/items/${id}`, ItemStatus.parse),
    uploadAudio: (id: string, audio: Blob) => {
      const type = audio.type || 'application/octet-stream';
      // A File, not a plain Blob: Capacitor's native HTTP bridge sends a File as raw bytes but
      // serialises a Blob as JSON ("{}"). Browsers treat both the same.
      const body = new File([audio], 'recording', { type });
      return call(`/api/items/${id}/audio`, ItemStatus.parse, { method: 'PUT', headers: { 'content-type': type }, body });
    },
    /** The text the phone made itself (spec 007). Never logged; the server keeps it only as long as any transcript. */
    uploadTranscript: (id: string, text: string, language: 'sv' | 'en') =>
      call(`/api/items/${id}/transcript`, ItemStatus.parse, json('PUT', { text, language })),
    getReview: (id: string) => call(`/api/items/${id}/review`, ReviewPayload.parse),
    /** `journalDate` (YYYY-MM-DD) is the date the entry is saved under; left out, the server uses the one it heard, else today's (spec 009). */
    approve: (id: string, text: string, journalDate?: string) =>
      call(`/api/items/${id}/approve`, ItemStatus.parse, json('POST', journalDate ? { text, journalDate } : { text })),
    discard: (id: string) => call(`/api/items/${id}`, none, json('DELETE', { confirm: true })),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
