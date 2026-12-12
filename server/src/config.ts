import { z } from 'zod';

const isIanaZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const schema = z.object({
  OWNER_GOOGLE_SUB: z.string().min(1),
  BLOB_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded'),
  OWNER_TIMEZONE: z.string().default('Europe/Stockholm').refine(isIanaZone, 'must be an IANA zone'),
  // At least one day: with none, deletion would coincide with the day-30 notice (FR-034). An empty value coerces to 0 and is refused.
  PENDING_GRACE_DAYS: z.coerce.number().int().min(1).default(7),
  DATA_DIR: z.string().default('./data'),
  PROVIDERS: z.enum(['fake', 'vendor']).default('fake'),
  OPENAI_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  OPENAI_BASE_URL: z.url().refine((u) => u.startsWith('https://'), 'must be https').optional(),
  TRANSCRIBE_MODEL: z.string().min(1).optional(),
  // Fable and Mythos are Covered Models that require 30-day retention at Anthropic (D5).
  COMPOSE_MODEL: z.string().min(1).refine((m) => !/^claude-(fable|mythos)/.test(m), 'Covered Model').optional(),
  JOURNAL_STORE: z.enum(['fake', 'google']).default('fake'),
  FAKE_FAIL: z.string().default(''),
  NODE_ENV: z.string().default('development'),
  PUBLIC_URL: z.url().default('http://localhost:8787'),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  /** SHA-256 fingerprint(s) of the release signing certificate, comma-separated (App Links, D2). */
  ANDROID_CERT_SHA256: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((f) => f.trim().toUpperCase()).filter(Boolean))
    .refine((fs) => fs.every((f) => /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(f)), 'must be SHA-256 fingerprints'),
})
  .superRefine((e, ctx) => {
    const fail = (name: string) => ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
    if (e.GOOGLE_CLIENT_ID && !e.GOOGLE_CLIENT_SECRET) fail('GOOGLE_CLIENT_SECRET');
    if (e.JOURNAL_STORE === 'google' && !e.GOOGLE_CLIENT_ID) fail('GOOGLE_CLIENT_ID');
    if (e.PROVIDERS === 'vendor' && !e.OPENAI_API_KEY) fail('OPENAI_API_KEY');
    if (e.PROVIDERS === 'vendor' && !e.ANTHROPIC_API_KEY) fail('ANTHROPIC_API_KEY');
    if (e.NODE_ENV !== 'production') return;
    if (e.PROVIDERS === 'fake') fail('PROVIDERS');
    // The in-memory store would report entries as saved and lose them on restart (Constitution V).
    if (e.JOURNAL_STORE !== 'google') fail('JOURNAL_STORE');
    if (!e.PUBLIC_URL.startsWith('https://')) fail('PUBLIC_URL');
    if (!e.GOOGLE_CLIENT_ID) fail('GOOGLE_CLIENT_ID');
    if (e.ANDROID_CERT_SHA256.length === 0) fail('ANDROID_CERT_SHA256');
  });

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: Record<string, string | undefined>) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    // Name the offending variables only; never echo values (they may be secrets).
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join('.')))];
    throw new Error(`Invalid configuration: ${names.join(', ')}`);
  }
  const e = parsed.data;
  return {
    ownerGoogleSub: e.OWNER_GOOGLE_SUB,
    blobKey: Buffer.from(e.BLOB_KEY, 'base64'),
    /** Seeds Manifest.timezone at bootstrap only; the manifest is authoritative afterwards. */
    timezone: e.OWNER_TIMEZONE,
    pendingGraceDays: e.PENDING_GRACE_DAYS,
    dataDir: e.DATA_DIR,
    providers: e.PROVIDERS,
    /** Transcription (OpenAI) and composition (Anthropic) settings, D5. Keys stay server-side. */
    vendor:
      e.PROVIDERS === 'vendor'
        ? {
            openaiApiKey: e.OPENAI_API_KEY!,
            anthropicApiKey: e.ANTHROPIC_API_KEY!,
            openaiBaseUrl: e.OPENAI_BASE_URL,
            transcribeModel: e.TRANSCRIBE_MODEL,
            composeModel: e.COMPOSE_MODEL,
          }
        : null,
    journalStore: e.JOURNAL_STORE,
    faults: e.FAKE_FAIL.split(',').filter(Boolean),
    production: e.NODE_ENV === 'production',
    publicUrl: e.PUBLIC_URL.replace(/\/+$/, ''),
    androidCertSha256: e.ANDROID_CERT_SHA256,
    google: e.GOOGLE_CLIENT_ID ? { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET! } : null,
  };
}
