import { describe, it, expect } from 'vitest';
import { buildTestServer, OWNER_SUB } from '../helpers/test-server';
import { loadManifest } from '../../src/journal/manifest';
import { ROOT_FOLDER_NAME } from '../../src/journal/bootstrap';

type S = Awaited<ReturnType<typeof buildTestServer>>;

async function connect(s: S) {
  const start = await s.app.inject({ method: 'POST', url: '/api/google/connect/start', headers: { cookie: s.cookie } });
  return s.app.inject({ url: `/api/auth/google/callback?${s.google.consent(start.json().url, { sub: OWNER_SUB })}` });
}
const rootId = (s: S) => (s.db.prepare('SELECT root_folder_id AS id FROM google_connection').get() as { id: string | null }).id;

describe('US2 first-connection setup (research.md §R1)', () => {
  it('creates the root folder and manifest once on first connection', async () => {
    const s = await buildTestServer({ connected: false });
    expect(rootId(s)).toBeNull();
    await connect(s);
    const id = rootId(s)!;
    const m = await loadManifest(s.journal, id);
    expect(m).toMatchObject({ rootFolderId: id, timezone: 'Europe/Stockholm', years: [] });
    expect((await s.journal.ensureFolder('root', ROOT_FOLDER_NAME)).created).toBe(false);
  });

  it('reconnecting reuses the root by its stored ID and keeps the manifest', async () => {
    const s = await buildTestServer({ connected: false });
    await connect(s);
    const id = rootId(s)!;
    const before = await loadManifest(s.journal, id);
    await s.app.inject({ method: 'DELETE', url: '/api/google/connection', headers: { cookie: s.cookie } });
    expect(rootId(s)).toBe(id); // folder IDs are metadata, not credentials
    s.clock.advance(60_000);
    await connect(s);
    expect(rootId(s)).toBe(id);
    expect(await loadManifest(s.journal, id)).toEqual(before);
  });

  it('a setup failure still returns to the app, and setup is retried on next use', async () => {
    const s = await buildTestServer({ connected: false });
    const real = s.journal.ensureFolder;
    s.journal.ensureFolder = async () => {
      throw new Error('drive unavailable');
    };
    const res = await connect(s);
    expect(res.headers.location).toMatch(/google=setup-failed$/);
    expect(rootId(s)).toBeNull();
    s.journal.ensureFolder = real;
    expect(await s.ensureRoot()).toBe(rootId(s));
  });
});
