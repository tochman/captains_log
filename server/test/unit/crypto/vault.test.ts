import { describe, it, expect } from 'vitest';
import { createVault } from '../../../src/crypto/vault';

const vault = createVault(Buffer.alloc(32, 9));
const plain = new TextEncoder().encode('fictional entry about a lighthouse');

describe('vault', () => {
  it('round-trips with the same operation id', () => {
    expect(Buffer.from(vault.open(vault.seal(plain, 'op-a'), 'op-a'))).toEqual(Buffer.from(plain));
  });

  it('refuses to open under another operation id', () => {
    expect(() => vault.open(vault.seal(plain, 'op-a'), 'op-b')).toThrow();
  });

  it('detects tampering', () => {
    const sealed = vault.seal(plain, 'op-a');
    sealed[sealed.length - 1]! ^= 1;
    expect(() => vault.open(sealed, 'op-a')).toThrow();
  });

  it('uses a fresh IV for every seal and never stores plaintext', () => {
    const a = vault.seal(plain, 'op-a');
    const b = vault.seal(plain, 'op-a');
    expect(a.subarray(0, 12)).not.toEqual(b.subarray(0, 12));
    expect(Buffer.from(a).includes(Buffer.from(plain))).toBe(false);
  });

  it('requires a 32-byte key', () => {
    expect(() => createVault(Buffer.alloc(16))).toThrow();
  });
});
