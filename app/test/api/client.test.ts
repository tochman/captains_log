import { describe, it, expect, vi } from 'vitest';
import { createApiClient, ApiError, NETWORK_RETRY_DELAYS_MS } from '../../src/api/client';

const ID = '11111111-1111-4111-8111-111111111111';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('API client', () => {
  it('sends credentials and parses typed responses', async () => {
    const fetchImpl = vi.fn(async () => json(200, { id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE' }));
    const api = createApiClient('https://example.test', fetchImpl);
    expect((await api.getItem(ID)).stage).toBe('READY_FOR_REVIEW');
    expect(fetchImpl).toHaveBeenCalledWith(`https://example.test/api/items/${ID}`, expect.objectContaining({ credentials: 'include' }));
  });

  it('uploads audio with PUT and the right content type', async () => {
    const fetchImpl = vi.fn(async () => json(202, { id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' }));
    const api = createApiClient('', fetchImpl);
    await api.uploadAudio(ID, new Blob(['x'], { type: 'audio/webm' }));
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/items/${ID}/audio`);
    expect(init.method).toBe('PUT');
    expect(new Headers(init.headers).get('content-type')).toBe('audio/webm');
  });

  it('posts approval text and fetches review payloads', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(200, { id: ID, transcript: 't', composed: 'c', uncertainSpans: [] }))
      .mockResolvedValueOnce(json(202, { id: ID, stage: 'AWAITING_SAVE', lastFailure: null, action: 'NONE' }));
    const api = createApiClient('', fetchImpl);
    expect((await api.getReview(ID)).composed).toBe('c');
    await api.approve(ID, 'final text');
    expect(fetchImpl.mock.calls[1]![1]).toMatchObject({ method: 'POST', body: JSON.stringify({ text: 'final text' }) });
  });

  it('turns error bodies into ApiError with code and action', async () => {
    const api = createApiClient('', async () =>
      json(401, { error: { code: 'UNAUTHENTICATED', message: 'Please sign in to continue.', action: 'SIGN_IN' } }),
    );
    await expect(api.getItem(ID)).rejects.toMatchObject({ code: 'UNAUTHENTICATED', action: 'SIGN_IN', status: 401 });
  });

  it('falls back to a generic error for malformed or network failures', async () => {
    const bad = createApiClient('', async () => new Response('<html>', { status: 502 }));
    await expect(bad.getItem(ID)).rejects.toBeInstanceOf(ApiError);
    const offline = createApiClient(
      '',
      async () => {
        throw new TypeError('Failed to fetch');
      },
      async () => {},
    );
    await expect(offline.getItem(ID)).rejects.toMatchObject({ code: 'NETWORK' });
  });

  describe('a read that finds no network is tried again before it is given up (owner, 2026-12-13)', () => {
    const ok = () => new Response(JSON.stringify({ id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE', transcribedBy: 'CLOUD' }), { status: 200, headers: { 'content-type': 'application/json' } });
    const down = () => {
      throw new TypeError('Failed to fetch');
    };

    it('answers normally when the network comes back within the waits, and waited as long as it should', async () => {
      const waits: number[] = [];
      const fetchImpl = vi.fn().mockImplementationOnce(down).mockImplementationOnce(down).mockImplementationOnce(ok);
      const api = createApiClient('', fetchImpl, async (ms) => void waits.push(ms));
      await expect(api.getItem(ID)).resolves.toMatchObject({ id: ID });
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(waits).toEqual(NETWORK_RETRY_DELAYS_MS);
    });

    it('says there is no connection only after the last try', async () => {
      const fetchImpl = vi.fn(down);
      const api = createApiClient('', fetchImpl, async () => {});
      await expect(api.getItem(ID)).rejects.toMatchObject({ code: 'NETWORK', action: 'RETRY' });
      expect(fetchImpl).toHaveBeenCalledTimes(1 + NETWORK_RETRY_DELAYS_MS.length);
    });

    it('does not repeat an upload of audio or of text either (spec 007 convergence): it may have arrived', async () => {
      for (const send of [(api: ReturnType<typeof createApiClient>) => api.uploadAudio(ID, new Blob(['fictional audio'], { type: 'audio/webm' })), (api: ReturnType<typeof createApiClient>) => api.uploadTranscript(ID, 'Fictional words.', 'en')]) {
        const fetchImpl = vi.fn(down);
        await expect(send(createApiClient('', fetchImpl, async () => {}))).rejects.toMatchObject({ code: 'NETWORK' });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
      }
    });

    it('never repeats a request that changes something: it may have arrived', async () => {
      const fetchImpl = vi.fn(down);
      const api = createApiClient('', fetchImpl, async () => {});
      await expect(api.approve(ID, 'text')).rejects.toMatchObject({ code: 'NETWORK' });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
  });
});

describe('API client defaults', () => {
  it('uses global fetch and a generic content type for untyped audio', async () => {
    const spy = vi.fn(async () => json(202, { id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' }));
    vi.stubGlobal('fetch', spy);
    await createApiClient('').uploadAudio(ID, new Blob(['x']));
    expect(new Headers((spy.mock.calls[0] as unknown as [string, RequestInit])[1].headers).get('content-type')).toBe('application/octet-stream');
    vi.unstubAllGlobals();
  });
});

describe('audio upload on Android (found on a device, 2026-12-11)', () => {
  // Capacitor's native HTTP bridge sends a File as raw bytes, but serialises a plain Blob as
  // JSON ("{}") and decodes a Uint8Array as text. The recording must therefore go as a File.
  it('sends the recording as a File with its bytes and type intact', async () => {
    const spy = vi.fn(async () => json(202, { id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' }));
    const bytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0xff, 0x00]);
    await createApiClient('', spy).uploadAudio(ID, new Blob([bytes], { type: 'audio/webm;codecs=opus' }));
    const body = (spy.mock.calls[0] as unknown as [string, RequestInit])[1].body;
    expect(body).toBeInstanceOf(File);
    expect((body as File).type).toBe('audio/webm;codecs=opus');
    expect(new Uint8Array(await (body as File).arrayBuffer())).toEqual(bytes);
  });

  it('gives an untyped recording the octet-stream type', async () => {
    const spy = vi.fn(async () => json(202, { id: ID, stage: 'AWAITING_TRANSCRIPTION', lastFailure: null, action: 'NONE' }));
    await createApiClient('', spy).uploadAudio(ID, new Blob(['x']));
    expect(((spy.mock.calls[0] as unknown as [string, RequestInit])[1].body as File).type).toBe('application/octet-stream');
  });
});

describe('discard', () => {
  it('sends an explicit confirmation and accepts an empty 204', async () => {
    const spy = vi.fn(async () => new Response(null, { status: 204 }));
    await expect(createApiClient('', spy).discard(ID)).resolves.toBeUndefined();
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/items/${ID}`);
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body as string)).toEqual({ confirm: true });
  });
});

describe('auth endpoints', () => {
  it('me, session exchange, sign-out and Google connect/disconnect', async () => {
    const spy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/me')) return json(200, { owner: true, name: 'Fictional Owner', google: { status: 'CONNECTED' }, attentionCount: 2 });
      if (url.endsWith('/connect/start')) return json(200, { url: 'https://accounts.google.test/x' });
      if (url.endsWith('/google/connection')) return json(200, { revokedAtGoogle: false });
      if (init?.method === 'DELETE') return new Response(null, { status: 204 });
      return new Response(null, { status: 204 });
    });
    const c = createApiClient('', spy);
    expect((await c.me()).attentionCount).toBe(2);
    await c.createSession('code-1');
    expect(JSON.parse((spy.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)).toEqual({ code: 'code-1' });
    await c.signOut();
    expect(await c.startGoogleConnect()).toEqual({ url: 'https://accounts.google.test/x' });
    expect(await c.disconnectGoogle()).toEqual({ revokedAtGoogle: false });
    spy.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await c.disconnectGoogle()).toEqual({ revokedAtGoogle: true });
  });
});

describe('pending endpoints', () => {
  it('lists items, retries and previews a discard', async () => {
    const item = { id: ID, stage: 'SAVE_NEEDS_ACTION', createdAt: '2026-12-11T10:00:00.000Z', lastFailure: 'UNKNOWN', action: 'RETRY', remindDue: null, remindAt: '2027-01-03T10:00:00.000Z', noticeAt: '2027-01-10T10:00:00.000Z', deleteAt: '2027-01-17T10:00:00.000Z' };
    const spy = vi.fn(async (url: string) => {
      if (url.endsWith('/api/items')) return json(200, [item]);
      if (url.endsWith('/retry')) return json(202, { id: ID, stage: 'AWAITING_SAVE', lastFailure: null, action: 'NONE' });
      return json(200, { deletes: ['APPROVED'] });
    });
    const c = createApiClient('', spy);
    expect(await c.listItems()).toEqual([item]);
    expect((await c.retry(ID)).stage).toBe('AWAITING_SAVE');
    expect(await c.discardPreview(ID)).toEqual({ deletes: ['APPROVED'] });
  });
});

describe('flags', () => {
  it('lists flags and acknowledges one', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const flag = { documentId: 'doc-1', flaggedAt: '2026-12-11T10:00:00.000Z', modifiedTime: null, modifiedByOwner: null, historyMayBeIncomplete: true };
    const api = createApiClient('https://x.test', async (u, i) => {
      calls.push([u, i]);
      return u.endsWith('/api/flags') ? new Response(JSON.stringify([flag])) : new Response(null, { status: 204 });
    });
    expect(await api.flags()).toEqual([flag]);
    await api.acknowledgeFlag('doc/1');
    expect(calls[1]).toEqual(['https://x.test/api/flags/doc%2F1/acknowledge', expect.objectContaining({ method: 'POST' })]);
  });
});

it('fetches the privacy information', async () => {
  const info = { providers: [{ role: 'SIGN_IN', provider: 'Google sign-in', receives: 'x', purpose: 'y', retention: 'z' }] };
  const api = createApiClient('https://x.test', async () => new Response(JSON.stringify(info)));
  expect(await api.privacy()).toEqual(info);
});

describe('journal index (spec 005)', () => {
  const index = { years: [{ year: 2026, months: [{ month: 12, available: true, current: true, url: 'https://docs.google.com/document/d/d12/edit' }, { month: 9, available: false, current: false }] }] };
  it('fetches and parses the index', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(index)));
    const api = createApiClient('https://example.test', fetchImpl);
    expect(await api.journalIndex()).toEqual(index);
    expect(fetchImpl).toHaveBeenCalledWith('https://example.test/api/journal/index', expect.objectContaining({ credentials: 'include' }));
  });
  it('is tried three times when there is no network, and then says so, so the journal screen can say it in words', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const api = createApiClient('', fetchImpl, async () => {});
    await expect(api.journalIndex()).rejects.toMatchObject({ code: 'NETWORK', action: 'RETRY' });
    expect(fetchImpl).toHaveBeenCalledTimes(1 + NETWORK_RETRY_DELAYS_MS.length);
  });
  it('refuses a body that does not match the contract, so nothing unexpected reaches the screen', async () => {
    const api = createApiClient('', async () => new Response(JSON.stringify({ years: [{ year: 2026, months: [{ month: 1, available: false, current: false, text: 'x' }] }] })));
    await expect(api.journalIndex()).rejects.toBeDefined();
  });
  it('turns the reconnect and retry answers into ApiError with their action', async () => {
    const body = (code: string, action: string) => new Response(JSON.stringify({ error: { code, message: 'Fixed text.', action } }), { status: 409 });
    await expect(createApiClient('', async () => body('AUTH_REVOKED', 'RECONNECT_GOOGLE')).journalIndex()).rejects.toMatchObject({ code: 'AUTH_REVOKED', action: 'RECONNECT_GOOGLE' });
    await expect(createApiClient('', async () => body('TRANSIENT', 'RETRY')).journalIndex()).rejects.toMatchObject({ code: 'TRANSIENT', action: 'RETRY' });
  });
});

describe('transcript from the phone (spec 007)', () => {
  it('sends only the text and its language as JSON with PUT, and reads who transcribed', async () => {
    const fetchImpl = vi.fn(async () => json(202, { id: ID, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE', transcribedBy: 'PHONE' }));
    const api = createApiClient('https://example.test', fetchImpl);
    const status = await api.uploadTranscript(ID, 'Fictional words.', 'sv');
    expect(status.transcribedBy).toBe('PHONE');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://example.test/api/items/${ID}/transcript`);
    expect(init.method).toBe('PUT');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ text: 'Fictional words.', language: 'sv' });
  });
  it('reads an older server\'s item as transcribed in the cloud', async () => {
    const api = createApiClient('', async () => json(200, { id: ID, stage: 'READY_FOR_REVIEW', lastFailure: null, action: 'NONE' }));
    expect((await api.getItem(ID)).transcribedBy).toBe('CLOUD');
  });
  it('turns a conflict into an ApiError the caller can tell apart', async () => {
    const api = createApiClient('', async () => json(409, { error: { code: 'CONFLICT', message: 'This entry already started from a recording.', action: 'NONE' } }));
    await expect(api.uploadTranscript(ID, 'x', 'en')).rejects.toMatchObject({ code: 'CONFLICT', status: 409 });
  });
});

describe('the journal date (spec 009)', () => {
  const ok = () => json(202, { id: ID, stage: 'AWAITING_SAVE', lastFailure: null, action: 'NONE' });
  it('sends the date with the approval only when there is one', async () => {
    const fetchImpl = vi.fn(async () => ok());
    const api = createApiClient('', fetchImpl);
    await api.approve(ID, 'text', '2024-10-14');
    await api.approve(ID, 'text');
    const bodies = fetchImpl.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string));
    expect(bodies).toEqual([{ text: 'text', journalDate: '2024-10-14' }, { text: 'text' }]);
  });
  it('reads the journal date of a review, and a review without one', async () => {
    const base = { id: ID, transcript: 't', composed: 'c', uncertainSpans: [] };
    const withDate = createApiClient('', async () => json(200, { ...base, journalDate: { today: '2026-12-12', date: '2024-10-14', source: 'HEARD' } }));
    expect((await withDate.getReview(ID)).journalDate).toMatchObject({ date: '2024-10-14', source: 'HEARD' });
    const without = createApiClient('', async () => json(200, base));
    expect((await without.getReview(ID)).journalDate).toBeUndefined();
  });
  it('shows the server\'s plain message for a refused date', async () => {
    const api = createApiClient('', async () => json(400, { error: { code: 'VALIDATION', message: 'A journal entry cannot be dated in the future.', action: 'NONE' } }));
    await expect(api.approve(ID, 'text', '2031-01-01')).rejects.toMatchObject({ message: 'A journal entry cannot be dated in the future.' });
  });
});

