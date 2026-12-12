import { describe, it, expect } from 'vitest';
import { buildTestApp } from '../helpers/test-app';
import { createFakeGoogleOAuth } from '../../src/auth/fake-google-oauth';
import { pkcePair } from '../../src/auth/oauth';
import { FAKE_CONSENT_PATH, registerFakeGoogleConsent } from '../../src/http/routes/dev-fake-google';

describe('dev fake Google consent page (quickstart V4)', () => {
  it('asks for an account sub, then redirects back with a code for that sub', async () => {
    const fake = createFakeGoogleOAuth(`http://localhost:8787${FAKE_CONSENT_PATH}`);
    const { app } = await buildTestApp((a) => registerFakeGoogleConsent(a, fake, 'owner-<sub>'));
    const auth = new URL(fake.oauth.authorizeUrl({ state: 'st', codeChallenge: 'ch', redirectUri: 'http://localhost:8787/api/auth/signin/callback', scopes: ['openid'], offline: false }));
    const form = await app.inject({ url: auth.pathname + auth.search });
    expect(form.headers['content-type']).toMatch(/text\/html/);
    expect(form.body).toContain('value="owner-&#60;sub&#62;"');
    expect(form.body).toContain('name="state" value="st"');
    const go = await app.inject({ url: `${auth.pathname}${auth.search}&sub=someone-else` });
    expect(go.statusCode).toBe(302);
    const back = new URL(go.headers.location as string);
    expect(back.pathname).toBe('/api/auth/signin/callback');
    expect(back.searchParams.get('state')).toBe('st');
    await expect(fake.oauth.exchangeCode({ code: back.searchParams.get('code')!, codeVerifier: 'wrong', redirectUri: back.origin + back.pathname })).rejects.toBeTruthy();
  });

  it('offers a fictional display name, passed on as the profile name', async () => {
    const fake = createFakeGoogleOAuth(`http://localhost:8787${FAKE_CONSENT_PATH}`);
    const { app } = await buildTestApp((a) => registerFakeGoogleConsent(a, fake, 'owner-1'));
    const redirectUri = 'http://localhost:8787/api/auth/signin/callback';
    const { verifier, challenge } = pkcePair();
    const auth = new URL(fake.oauth.authorizeUrl({ state: 'st', codeChallenge: challenge, redirectUri, scopes: ['openid', 'profile'], offline: false }));
    expect((await app.inject({ url: auth.pathname + auth.search })).body).toContain('name="name" value="Fictional Owner"');
    const go = await app.inject({ url: `${auth.pathname}${auth.search}&sub=owner-1&name=${encodeURIComponent('Test Pilot')}` });
    const code = new URL(go.headers.location as string).searchParams.get('code')!;
    expect((await fake.oauth.exchangeCode({ code, codeVerifier: verifier, redirectUri })).name).toBe('Test Pilot');
  });
});
