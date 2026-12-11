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
  PENDING_GRACE_DAYS: z.coerce.number().int().min(0).default(7),
  DATA_DIR: z.string().default('./data'),
  PROVIDERS: z.enum(['fake']).default('fake'),
  JOURNAL_STORE: z.enum(['fake', 'google']).default('fake'),
  FAKE_FAIL: z.string().default(''),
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
    journalStore: e.JOURNAL_STORE,
    faults: e.FAKE_FAIL.split(',').filter(Boolean),
  };
}
