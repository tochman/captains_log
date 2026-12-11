import { describe, it, expect } from 'vitest';
import { loadConfig } from '../../src/config';

const KEY = Buffer.alloc(32, 7).toString('base64');
const base = { OWNER_GOOGLE_SUB: 'owner-sub-123', BLOB_KEY: KEY };

describe('loadConfig', () => {
  it('applies defaults', () => {
    const c = loadConfig(base);
    expect(c.ownerGoogleSub).toBe('owner-sub-123');
    expect(c.timezone).toBe('Europe/Stockholm');
    expect(c.pendingGraceDays).toBe(7);
    expect(c.blobKey).toHaveLength(32);
    expect(c.providers).toBe('fake');
    expect(c.journalStore).toBe('fake');
  });

  it('requires the owner identity', () => {
    expect(() => loadConfig({ BLOB_KEY: KEY })).toThrow(/OWNER_GOOGLE_SUB/);
  });

  it('requires a 32-byte blob key and never echoes its value', () => {
    expect(() => loadConfig({ OWNER_GOOGLE_SUB: 'x' })).toThrow(/BLOB_KEY/);
    const bad = Buffer.alloc(16, 1).toString('base64');
    try {
      loadConfig({ OWNER_GOOGLE_SUB: 'x', BLOB_KEY: bad });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).toMatch(/BLOB_KEY/);
      expect(String(e)).not.toContain(bad);
    }
  });

  it('rejects an invalid IANA timezone', () => {
    expect(() => loadConfig({ ...base, OWNER_TIMEZONE: 'Mars/Olympus' })).toThrow(/OWNER_TIMEZONE/);
    expect(loadConfig({ ...base, OWNER_TIMEZONE: 'Europe/London' }).timezone).toBe('Europe/London');
  });

  it('parses the grace period and rejects nonsense', () => {
    expect(loadConfig({ ...base, PENDING_GRACE_DAYS: '3' }).pendingGraceDays).toBe(3);
    expect(() => loadConfig({ ...base, PENDING_GRACE_DAYS: '-1' })).toThrow(/PENDING_GRACE_DAYS/);
  });
});

describe('loadConfig — sign-in and transport (US2)', () => {
  it('defaults to development on localhost', () => {
    expect(loadConfig(base)).toMatchObject({ production: false, publicUrl: 'http://localhost:8787', google: null });
  });

  it('reads Google client credentials together', () => {
    expect(loadConfig({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }).google).toEqual({ clientId: 'id', clientSecret: 's' });
    expect(() => loadConfig({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it('production requires an https PUBLIC_URL and Google credentials', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'http://x.test' })).toThrow(/PUBLIC_URL/);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://x.test' })).toThrow(/GOOGLE_CLIENT_ID/);
    const c = loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://x.test/', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' });
    expect(c).toMatchObject({ production: true, publicUrl: 'https://x.test' });
  });
});

it('the real journal store needs real Google credentials', () => {
  expect(() => loadConfig({ ...base, JOURNAL_STORE: 'google' })).toThrow(/GOOGLE_CLIENT_ID/);
  expect(loadConfig({ ...base, JOURNAL_STORE: 'google', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }).journalStore).toBe('google');
});
