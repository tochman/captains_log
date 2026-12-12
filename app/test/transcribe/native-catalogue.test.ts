import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATALOGUE } from '../../src/transcribe/catalogue';

const JAVA = resolve(__dirname, '../../android/app/src/main/java/org/captainslog/app/transcribe/ModelCatalogue.java');

/** The Android plugin checks the downloads against its own copy of the catalogue, so the two must not drift (contracts/plugin.md). */
describe('the native model catalogue mirrors the app\'s', () => {
  const source = readFileSync(JAVA, 'utf8');
  const native = [...source.matchAll(/new Model\("([^"]+)", "([^"]+)", (\d+)L, "([0-9a-f]{64})"\)/g)].map((m) => ({
    id: m[1],
    url: m[2],
    bytes: Number(m[3]),
    sha256: m[4],
  }));

  it('lists the same models in the same order, with the same address, size and checksum', () => {
    expect(native).toEqual(CATALOGUE.map(({ id, url, bytes, sha256 }) => ({ id, url, bytes, sha256 })));
  });
});
