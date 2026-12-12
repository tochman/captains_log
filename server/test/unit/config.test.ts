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
    const c = loadConfig({ ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://x.test/', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', PROVIDERS: 'vendor', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', ANDROID_CERT_SHA256: FP, JOURNAL_STORE: 'google' });
    expect(c).toMatchObject({ production: true, publicUrl: 'https://x.test' });
  });
});

const FP = 'AB:'.repeat(31) + 'AB';

describe('Android signing certificate for App Links (D2)', () => {
  it('defaults to none outside production', () => {
    expect(loadConfig(base).androidCertSha256).toEqual([]);
  });

  it('accepts one or more SHA-256 fingerprints, normalised to upper case', () => {
    const lower = 'cd:'.repeat(31) + 'cd';
    expect(loadConfig({ ...base, ANDROID_CERT_SHA256: `${FP}, ${lower}` }).androidCertSha256).toEqual([FP, lower.toUpperCase()]);
  });

  it.each(['AB:CD', 'AB'.repeat(32), `${FP}:AB`, 'ZZ:'.repeat(31) + 'ZZ'])('rejects a malformed fingerprint (%s) without echoing it', (bad) => {
    expect(() => loadConfig({ ...base, ANDROID_CERT_SHA256: bad })).toThrow('Invalid configuration: ANDROID_CERT_SHA256');
  });

  it('is required in production: without it the release app cannot receive the sign-in return', () => {
    const prod = { ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://x.test', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', PROVIDERS: 'vendor', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a' };
    expect(() => loadConfig(prod)).toThrow(/ANDROID_CERT_SHA256/);
  });
});

describe('loadConfig — transcription and composition providers (D5, T104)', () => {
  const vendor = { ...base, PROVIDERS: 'vendor', OPENAI_API_KEY: 'sk-o', ANTHROPIC_API_KEY: 'sk-a' };

  it('vendor providers need both API keys, named but never echoed', () => {
    for (const missing of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) {
      const env: Record<string, string> = { ...vendor };
      delete env[missing];
      try {
        loadConfig(env);
        expect.unreachable();
      } catch (e) {
        expect(String(e)).toContain(missing);
        expect(String(e)).not.toMatch(/sk-o|sk-a/);
      }
    }
  });

  it('reads keys, optional models and an optional OpenAI base URL', () => {
    expect(loadConfig(vendor).vendor).toEqual({ openaiApiKey: 'sk-o', anthropicApiKey: 'sk-a', openaiBaseUrl: undefined, transcribeModel: undefined, composeModel: undefined });
    const c = loadConfig({ ...vendor, OPENAI_BASE_URL: 'https://eu.api.openai.com/v1', TRANSCRIBE_MODEL: 'whisper-1', COMPOSE_MODEL: 'claude-haiku-5-5' });
    expect(c.vendor).toMatchObject({ openaiBaseUrl: 'https://eu.api.openai.com/v1', transcribeModel: 'whisper-1', composeModel: 'claude-haiku-5-5' });
    expect(() => loadConfig({ ...vendor, OPENAI_BASE_URL: 'http://eu.api.openai.com/v1' })).toThrow(/OPENAI_BASE_URL/);
  });

  it('refuses Covered composition models, which require 30-day retention', () => {
    expect(() => loadConfig({ ...vendor, COMPOSE_MODEL: 'claude-fable-5-2' })).toThrow(/COMPOSE_MODEL/);
    expect(() => loadConfig({ ...vendor, COMPOSE_MODEL: 'claude-mythos-5-2' })).toThrow(/COMPOSE_MODEL/);
  });

  it('fake providers carry no vendor settings', () => {
    expect(loadConfig(base).vendor).toBeNull();
  });

  it('production refuses the fake providers', () => {
    const prod = { ...base, NODE_ENV: 'production', PUBLIC_URL: 'https://x.test', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', ANDROID_CERT_SHA256: FP };
    expect(() => loadConfig(prod)).toThrow(/PROVIDERS/);
    expect(loadConfig({ ...prod, PROVIDERS: 'vendor', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', JOURNAL_STORE: 'google' }).providers).toBe('vendor');
  });
});

describe('production needs the real journal store (Constitution V "saved means confirmed", FR-028)', () => {
  const prod = {
    ...base,
    NODE_ENV: 'production',
    PUBLIC_URL: 'https://x.test',
    GOOGLE_CLIENT_ID: 'i',
    GOOGLE_CLIENT_SECRET: 's',
    ANDROID_CERT_SHA256: FP,
    PROVIDERS: 'vendor',
    OPENAI_API_KEY: 'o',
    ANTHROPIC_API_KEY: 'a',
  };

  it('refuses to start without it: the in-memory store would report entries as saved and lose them on restart', () => {
    expect(() => loadConfig(prod)).toThrow('Invalid configuration: JOURNAL_STORE');
    expect(() => loadConfig({ ...prod, JOURNAL_STORE: 'fake' })).toThrow('Invalid configuration: JOURNAL_STORE');
    expect(loadConfig({ ...prod, JOURNAL_STORE: 'google' }).journalStore).toBe('google');
  });

  it('still defaults to the in-memory store in development', () => {
    expect(loadConfig(base).journalStore).toBe('fake');
  });
});

it('the real journal store needs real Google credentials', () => {
  expect(() => loadConfig({ ...base, JOURNAL_STORE: 'google' })).toThrow(/GOOGLE_CLIENT_ID/);
  expect(loadConfig({ ...base, JOURNAL_STORE: 'google', GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }).journalStore).toBe('google');
});

describe('the grace period before expiry (FR-034)', () => {
  it.each(['0', '', '-1', '1.5', 'abc'])('refuses %j: a notice must come before the deletion', (v) => {
    expect(() => loadConfig({ ...base, PENDING_GRACE_DAYS: v })).toThrow('Invalid configuration: PENDING_GRACE_DAYS');
  });

  it('accepts one day or more, and defaults to seven', () => {
    expect(loadConfig({ ...base, PENDING_GRACE_DAYS: '1' }).pendingGraceDays).toBe(1);
    expect(loadConfig(base).pendingGraceDays).toBe(7);
  });
});
