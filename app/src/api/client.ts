import { ErrorBody, ItemStatus, ReviewPayload, type Action } from '@captains-log/shared';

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
export function createApiClient(baseUrl: string, fetchImpl: FetchLike = (u, i) => fetch(u, i)) {
  async function call<T>(path: string, parse: (v: unknown) => T, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, { ...init, credentials: 'include' });
    } catch {
      throw new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.');
    }
    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      const err = ErrorBody.safeParse(body);
      if (err.success) throw new ApiError(err.data.error.code, err.data.error.action, res.status, err.data.error.message);
      throw new ApiError('INTERNAL', 'RETRY', res.status, 'Something went wrong. Please try again.');
    }
    return parse(body);
  }

  return {
    getItem: (id: string) => call(`/api/items/${id}`, ItemStatus.parse),
    uploadAudio: (id: string, audio: Blob) =>
      call(`/api/items/${id}/audio`, ItemStatus.parse, {
        method: 'PUT',
        headers: { 'content-type': audio.type || 'application/octet-stream' },
        body: audio,
      }),
    getReview: (id: string) => call(`/api/items/${id}/review`, ReviewPayload.parse),
    approve: (id: string, text: string) =>
      call(`/api/items/${id}/approve`, ItemStatus.parse, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text }),
      }),
    discard: (id: string) =>
      call(`/api/items/${id}`, () => undefined, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
