import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** AES-256-GCM. Layout: iv(12) | tag(16) | ciphertext. AAD = operation id (research.md §R10). */
export function createVault(key: Buffer) {
  if (key.length !== 32) throw new Error('vault key must be 32 bytes');
  return {
    seal(plain: Uint8Array, aad: string): Buffer {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(Buffer.from(aad));
      const ct = Buffer.concat([c.update(plain), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), ct]);
    },
    open(sealed: Uint8Array, aad: string): Uint8Array {
      const buf = Buffer.from(sealed);
      const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      d.setAAD(Buffer.from(aad));
      d.setAuthTag(buf.subarray(12, 28));
      return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
    },
  };
}

export type Vault = ReturnType<typeof createVault>;
