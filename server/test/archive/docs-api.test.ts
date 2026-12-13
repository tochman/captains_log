import { describe, it, expect, vi } from 'vitest';
import { createArchiveReader, createMonthWriter } from '../../src/archive/docs-api';
import { ProviderError } from '../../src/errors';

type Route = [status: number, body: unknown, headers?: Record<string, string>];
function mock(routes: Route[]) {
  const calls: { method: string; url: string; body?: string }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? 'GET', url, body: init.body as string | undefined });
    const [status, body, headers] = routes.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status, headers });
  });
  return { fetchImpl, calls };
}
const token = async () => 'at-fictional';
const sleep = vi.fn(async () => {});

describe('reading the archive (FR-A01)', () => {
  it('asks Docs for the tabs, and returns the chosen one with its lists and how many there are', async () => {
    const { fetchImpl, calls } = mock([[200, { tabs: [{ documentTab: { body: { content: [{ endIndex: 1 }] }, lists: { l1: {} } } }, { documentTab: { body: { content: [] } } }] }]]);
    const r = await createArchiveReader({ accessToken: token, fetchImpl }).getDocument('archive-1', 1);
    expect(calls[0]!.url).toContain('includeTabsContent=true');
    expect(r.tabCount).toBe(2);
    expect(r.body).toEqual({ content: [] }); // the second tab
    const first = await createArchiveReader({ accessToken: token, fetchImpl: mock([[200, { tabs: [{ documentTab: { body: { content: [{ endIndex: 1 }] }, lists: { l1: {} } } }] }]]).fetchImpl }).getDocument('archive-1');
    expect(first.lists).toEqual({ l1: {} });
  });

  it('refuses a tab that does not exist', async () => {
    const { fetchImpl } = mock([[200, { tabs: [{ documentTab: { body: { content: [] } } }] }]]);
    await expect(createArchiveReader({ accessToken: token, fetchImpl }).getDocument('archive-1', 3)).rejects.toThrow(/tab 3/);
  });

  it('can only read: it has no write operation, and every request it makes is a GET', async () => {
    const { fetchImpl, calls } = mock([[200, { tabs: [{ documentTab: { body: { content: [] } } }] }]]);
    const reader = createArchiveReader({ accessToken: token, fetchImpl });
    expect(Object.keys(reader)).toEqual(['getDocument']);
    await reader.getDocument('archive-1');
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('reports a failure by its kind only, never with what Google sent back', async () => {
    const { fetchImpl } = mock([[403, { error: { message: 'FICTIONAL ENTRY TEXT echoed back' } }]]);
    const err = await createArchiveReader({ accessToken: token, fetchImpl }).getDocument('archive-1').catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.kind).toBe('PERMISSION_DENIED');
    expect(String(err.message)).not.toMatch(/FICTIONAL/);
  });
});

describe('writing a month (FR-A04)', () => {
  it('sends a batch, pinned to a revision when given, and returns the new revision', async () => {
    const { fetchImpl, calls } = mock([[200, { writeControl: { requiredRevisionId: 'rev-2' } }]]);
    const w = createMonthWriter({ accessToken: token, fetchImpl, sleep });
    expect(await w.batchUpdate('doc-1', [{ insertText: { location: { index: 1 }, text: 'x' } }], 'rev-1')).toEqual({ revisionId: 'rev-2' });
    expect(calls[0]!.url).toContain('/documents/doc-1:batchUpdate');
    expect(JSON.parse(calls[0]!.body!)).toMatchObject({ writeControl: { requiredRevisionId: 'rev-1' } });
  });

  it('waits and tries again on rate limits and server errors, as long as Google asked or the backoff, and then stops', async () => {
    const sleeps: number[] = [];
    const { fetchImpl } = mock([
      [429, {}, { 'retry-after': '7' }],
      [503, {}],
      [200, { writeControl: { requiredRevisionId: 'rev-3' } }],
    ]);
    const w = createMonthWriter({ accessToken: token, fetchImpl, sleep: async (ms) => void sleeps.push(ms) });
    expect((await w.batchUpdate('doc-1', [])).revisionId).toBe('rev-3');
    expect(sleeps[0]).toBe(7000);
    expect(sleeps[1]).toBeGreaterThanOrEqual(1000);

    const giveUp = mock(Array.from({ length: 10 }, () => [503, {}] as Route));
    const failed = await createMonthWriter({ accessToken: token, fetchImpl: giveUp.fetchImpl, sleep, maxTries: 3 }).batchUpdate('doc-1', []).catch((e) => e);
    expect(failed.kind).toBe('TRANSIENT');
    expect(giveUp.fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry a request Google refused as invalid or forbidden', async () => {
    for (const status of [400, 403, 404]) {
      const { fetchImpl } = mock([[status, {}]]);
      await expect(createMonthWriter({ accessToken: token, fetchImpl, sleep }).batchUpdate('doc-1', [])).rejects.toBeInstanceOf(ProviderError);
      expect(fetchImpl).toHaveBeenCalledOnce();
    }
  });

  it('moves a file it made to the trash, and nothing else about it', async () => {
    const { fetchImpl, calls } = mock([[200, {}]]);
    await createMonthWriter({ accessToken: token, fetchImpl, sleep }).trash('doc-1');
    expect(calls[0]).toMatchObject({ method: 'PATCH' });
    expect(calls[0]!.url).toContain('/files/doc-1');
    expect(JSON.parse(calls[0]!.body!)).toEqual({ trashed: true });
  });
});

describe('a write whose new revision Google does not report (spec 004 convergence, Constitution V)', () => {
  it('is an error, so the next write is never sent without the revision it must be pinned to', async () => {
    const { fetchImpl } = mock([[200, {}]]);
    const failed = await createMonthWriter({ accessToken: token, fetchImpl, sleep }).batchUpdate('doc-1', [], 'rev-1').catch((e) => e);
    expect(failed).toBeInstanceOf(ProviderError);
    expect(failed.kind).toBe('UNKNOWN');
  });
});

