import { describe, it, expect } from 'vitest';
import { buildTestServer } from '../helpers/test-server';
import { privacyFor } from '../../src/http/routes/privacy';

const FORBIDDEN_CLAIMS = /no training|zero retention|zero data retention|not retained|never stored|deleted immediately|not used to train/i;

describe('GET /api/privacy (FR-045)', () => {
  it('lists every external provider, the data it receives and why, without retention or training claims', async () => {
    const s = await buildTestServer();
    const res = await s.app.inject({ method: 'GET', url: '/api/privacy', headers: { cookie: s.cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.providers.map((p: { role: string }) => p.role)).toEqual(['SIGN_IN', 'JOURNAL_STORAGE', 'SPEECH_MODELS', 'TRANSCRIPTION', 'COMPOSITION']);
    for (const p of body.providers) {
      expect(p).toEqual({ role: expect.any(String), provider: expect.any(String), receives: expect.any(String), purpose: expect.any(String), retention: expect.any(String) });
    }
    // The test server runs the offline stand-ins, so no real provider receives audio or text.
    expect(body.providers[3].provider).toMatch(/offline stand-in/i);
    expect(body.providers[4].provider).toMatch(/offline stand-in/i);
    expect(res.body).not.toMatch(FORBIDDEN_CLAIMS);
  });

  it('requires a session', async () => {
    const s = await buildTestServer();
    expect((await s.app.inject({ method: 'GET', url: '/api/privacy' })).statusCode).toBe(401);
  });
});

describe('privacy list with the real providers (D5)', () => {
  const list = privacyFor('vendor');
  const byRole = (r: string) => list.providers.find((p) => p.role === r)!;

  it('names OpenAI for recordings and Anthropic for the transcription only', () => {
    expect(byRole('TRANSCRIPTION').provider).toMatch(/OpenAI/);
    expect(byRole('TRANSCRIPTION').receives).toMatch(/recording/i);
    expect(byRole('COMPOSITION').provider).toMatch(/Anthropic/);
    expect(byRole('COMPOSITION').receives).toMatch(/transcription/i);
    expect(byRole('COMPOSITION').receives).toMatch(/no other journal/i);
  });

  it('does not claim to receive the account email, which is no longer asked for', () => {
    expect(byRole('SIGN_IN').receives).not.toMatch(/e-?mail/i);
    expect(byRole('SIGN_IN').receives).toMatch(/account ID/i);
  });

  it('says that a declined request may be re-run once on a second Claude model, with the same text and nothing else (FR-045, ADR 0001 D5)', () => {
    const composition = byRole('COMPOSITION');
    expect(composition.receives).toMatch(/declines/i);
    expect(composition.receives).toMatch(/second Claude model/i);
    expect(composition.receives).toMatch(/same (text|transcription)/i);
    expect(composition.retention).toMatch(/second model/i); // the same terms and the same open questions apply to it
  });

  it('says plainly that composition is processed outside the EU', () => {
    expect(byRole('COMPOSITION').retention).toMatch(/outside the EU/i);
  });

  it('says that when the device does the transcribing only the text comes to the server (spec 007 FR-L13)', () => {
    expect(byRole('TRANSCRIPTION').receives).toMatch(/only the text|only the resulting text/i);
  });

  it('makes no retention or training promise while account settings are unconfirmed', () => {
    expect(JSON.stringify(list)).not.toMatch(FORBIDDEN_CLAIMS);
    for (const r of ['TRANSCRIPTION', 'COMPOSITION']) expect(byRole(r).retention).toMatch(/not yet confirmed/i);
  });
});

describe('sign-in entry matches what is kept (profile scope, 2026-12-11)', () => {
  it('says the display name is kept with the session, not "only your account ID"', () => {
    const signIn = privacyFor('fake').providers.find((p) => p.role === 'SIGN_IN')!;
    expect(signIn.retention).not.toMatch(/only your account ID/);
    expect(signIn.retention).toMatch(/display name/i);
    expect(signIn.retention).toMatch(/sign out/i);
    expect(signIn.purpose).toMatch(/name/i);
  });
});

describe('privacy list for transcribing on the phone (spec 007, FR-L13)', () => {
  const real = privacyFor('vendor');
  const byRole = (r: string) => real.providers.find((p) => p.role === r)!;

  it('says audio stays on the device in the normal case, and goes to the transcription provider only when the cloud is used', () => {
    expect(byRole('TRANSCRIPTION').receives).toMatch(/only when the device cannot/i);
    expect(byRole('TRANSCRIPTION').receives).toMatch(/stays on your device/i);
    expect(byRole('TRANSCRIPTION').receives).toMatch(/recording/i);
  });

  it('says that downloading a speech model contacts Hugging Face and sends no journal data', () => {
    const models = byRole('SPEECH_MODELS');
    expect(models.provider).toMatch(/Hugging Face/);
    expect(models.receives).toMatch(/download/i);
    expect(models.receives).toMatch(/no recording, text or other journal content/i);
  });

  it('keeps the composition provider receiving only the transcription', () => {
    expect(byRole('COMPOSITION').receives).toMatch(/transcription/i);
  });

  it('makes no retention or training claim for the new entries either', () => {
    expect(JSON.stringify([byRole('SPEECH_MODELS'), byRole('TRANSCRIPTION')])).not.toMatch(FORBIDDEN_CLAIMS);
  });
});

