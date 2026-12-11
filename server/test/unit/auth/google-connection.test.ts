import { describe, it, expect } from 'vitest';
import { openDb } from '../../../src/db';
import { createVault } from '../../../src/crypto/vault';
import { createGoogleConnection, REQUIRED_SCOPES } from '../../../src/auth/google-connection';
import { createFlowStore } from '../../../src/auth/oauth';
import { ProviderError } from '../../../src/errors';
import { createFakeGoogleOAuth } from '../../../src/auth/fake-google-oauth';
import { fakeClock } from '../../helpers/fake-clock';

const setup = () => {
  const fake = createFakeGoogleOAuth();
  return { fake, conn: createGoogleConnection(openDb(':memory:'), createVault(Buffer.alloc(32, 9)), fake.oauth, () => new Date()) };
};

describe('Google connection store', () => {
  it('refuses to store a grant with the wrong scopes', () => {
    expect(() => setup().conn.store({ refreshToken: 'rt', scopes: ['openid'] })).toThrow(/scopes/);
  });

  it('gives AUTH_REVOKED without a connection and disconnects harmlessly', async () => {
    const { conn, fake } = setup();
    await expect(conn.accessToken()).rejects.toMatchObject({ kind: 'AUTH_REVOKED' });
    expect(await conn.disconnect()).toEqual({ revokedAtGoogle: true });
    expect(fake.revokeCalls).toEqual([]);
  });

  it('a transient refresh failure keeps the connection', async () => {
    const { conn, fake } = setup();
    conn.store({ refreshToken: 'rt', scopes: [...REQUIRED_SCOPES] });
    fake.oauth.refreshAccessToken = async () => {
      throw new ProviderError('TRANSIENT');
    };
    await expect(conn.accessToken()).rejects.toMatchObject({ kind: 'TRANSIENT' });
    expect(conn.status()).toBe('CONNECTED');
  });
});

describe('flow store', () => {
  it('values are single-use and expire; expired entries are purged', () => {
    const clock = fakeClock('2026-12-11T10:00:00Z');
    const flows = createFlowStore<number>(clock.now, 1000);
    const a = flows.issue(1);
    expect(flows.consume(a)).toBe(1);
    expect(flows.consume(a)).toBeNull();
    const b = flows.issue(2);
    clock.advance(1001);
    flows.issue(3); // purges b
    expect(flows.consume(b)).toBeNull();
    expect(flows.consume(undefined)).toBeNull();
  });
});
