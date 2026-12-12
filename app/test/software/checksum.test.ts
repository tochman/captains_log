import { describe, it, expect, vi } from 'vitest';
import { createChecksumReader } from '../../src/software/checksum';

describe('the checksum of the installed package (spec 008 FR-S11)', () => {
  const SHA = 'ab'.repeat(32);
  it('has none outside the installed app, and says so by returning nothing', async () => {
    expect(await createChecksumReader(null)()).toBeNull();
  });
  it('is the plugin\'s answer, when it is a SHA-256', async () => {
    const plugin = { apkSha256: vi.fn(async () => ({ sha256: SHA })) };
    expect(await createChecksumReader(plugin)()).toBe(SHA);
    expect(plugin.apkSha256).toHaveBeenCalledWith();
  });
  it('is nothing, rather than a guess, when the plugin fails or answers with something else', async () => {
    expect(await createChecksumReader({ apkSha256: async () => { throw Object.assign(new Error('x'), { code: 'unavailable' }); } })()).toBeNull();
    expect(await createChecksumReader({ apkSha256: async () => ({ sha256: 'not a checksum' }) })()).toBeNull();
    expect(await createChecksumReader({ apkSha256: async () => ({ sha256: SHA.toUpperCase() }) })()).toBe(SHA); // normalised to lower case
  });
});
