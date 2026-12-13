import { describe, it, expect } from 'vitest';
import { readZip } from '../sbom/zip';
import { makeZip } from './helpers/zip-writer';

describe('reading the files inside an APK (spec 008 convergence: the inventory is checked against the package)', () => {
  const zip = readZip(makeZip({ 'lib/arm64-v8a/libwhisper.so': { data: 'native' }, 'assets/public/sbom.json': { data: '{"a":1}', deflate: true }, 'classes.dex': { data: 'dex' } }));
  it('lists every file name', () => {
    expect(zip.names.sort()).toEqual(['assets/public/sbom.json', 'classes.dex', 'lib/arm64-v8a/libwhisper.so']);
  });
  it('reads a stored file and a compressed one', () => {
    expect(Buffer.from(zip.read('lib/arm64-v8a/libwhisper.so')).toString()).toBe('native');
    expect(Buffer.from(zip.read('assets/public/sbom.json')).toString()).toBe('{"a":1}');
  });
  it('says so for a file that is not there', () => {
    expect(() => zip.read('nope')).toThrow(/nope/);
  });
  it('refuses something that is not a zip, and a zip with a method it cannot read', () => {
    expect(() => readZip(Buffer.from('not a zip at all'))).toThrow(/zip/i);
    const odd = makeZip({ 'a.txt': { data: 'x' } });
    odd.writeUInt16LE(99, odd.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 10); // an unknown compression method
    odd.writeUInt16LE(99, 8);
    expect(() => readZip(odd).read('a.txt')).toThrow(/method/);
  });
});
