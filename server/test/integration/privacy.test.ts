import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';

describe('GET /api/privacy (FR-045)', () => {
  it('lists every external provider, the data it receives and why, without retention or training claims', async () => {
    const s = await buildTestServer();
    const res = await s.app.inject({ method: 'GET', url: '/api/privacy', headers: { cookie: s.cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.providers.map((p: { role: string }) => p.role)).toEqual(['SIGN_IN', 'JOURNAL_STORAGE', 'TRANSCRIPTION', 'COMPOSITION']);
    for (const p of body.providers) {
      expect(p).toEqual({ role: expect.any(String), provider: expect.any(String), receives: expect.any(String), purpose: expect.any(String), retention: expect.any(String) });
    }
    // Until D5 is decided, no real provider is named for audio or text.
    expect(body.providers[2].provider).toMatch(/not chosen yet/i);
    expect(res.body).not.toMatch(/no training|zero retention|not retained|never stored|deleted immediately/i);
  });

  it('requires a session', async () => {
    const s = await buildTestServer();
    expect((await s.app.inject({ method: 'GET', url: '/api/privacy' })).statusCode).toBe(401);
  });
});
