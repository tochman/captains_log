import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { capturedLog } from '../setup/log-leak';
import { loadManifest, saveManifest } from '../../src/journal/manifest';

const ID = 'acacacac-acac-4cac-8cac-acacacacacac';

describe('the owner timezone in config and in the manifest (data-model.md Owner.timezone)', () => {
  it('the manifest wins when they differ, and a content-free warning says so', async () => {
    const s = await buildTestServer({ now: '2026-12-11T22:00:00Z' });
    const manifest = await loadManifest(s.journal, s.rootFolderId);
    await saveManifest(s.journal, s.rootFolderId, { ...manifest, timezone: 'Asia/Tokyo' }); // config says Europe/Stockholm
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Entry.' } });
    await s.pipeline.drain();

    expect(s.pending.get(ID)!.saveDate).toBe('2026-12-12'); // 22:00 UTC is 07:00 on the 12th in Tokyo but 23:00 on the 11th in Stockholm: the manifest's zone counts
    const warned = capturedLog.filter((l) => l.includes('TIMEZONE_DIFFERS'));
    expect(warned).toHaveLength(1);
    expect(warned[0]).not.toMatch(/Tokyo|Stockholm/); // no values, nothing but the code
  });

  it('says nothing when they agree', async () => {
    const s = await buildTestServer();
    await s.app.inject({ method: 'PUT', url: `/api/items/${ID}/audio`, headers: { cookie: s.cookie, 'content-type': 'audio/webm' }, payload: Buffer.from('a thought') });
    await s.pipeline.drain();
    await s.app.inject({ method: 'POST', url: `/api/items/${ID}/approve`, headers: { cookie: s.cookie }, payload: { text: 'Entry.' } });
    await s.pipeline.drain();
    expect(capturedLog.filter((l) => l.includes('TIMEZONE_DIFFERS'))).toHaveLength(0);
  });
});
