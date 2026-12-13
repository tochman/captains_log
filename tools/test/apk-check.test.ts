import { describe, it, expect } from 'vitest';
import { verifyApk } from '../sbom/apk-check';
import { readZip } from '../sbom/zip';
import { makeZip } from './helpers/zip-writer';

const SBOM = '{"embedded":true}\n';
const doc = (components: string[], bundle = 'assets/index-AAA.js', fonts: string[] = []) => ({
  metadata: { component: { properties: [{ name: 'captainslog:webBundle', value: bundle }] } },
  components: [
    ...components.map((name) => ({ name, properties: [{ name: 'captainslog:source', value: 'native' }] })),
    ...fonts.map((name) => ({ name, properties: [{ name: 'captainslog:source', value: 'font' }] })),
  ],
});
const apk = (files: Record<string, string>) => readZip(makeZip(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { data: v, deflate: true }]))));
const GOOD = {
  'lib/arm64-v8a/libwhisper_v8fp16_va.so': 'x',
  'lib/arm64-v8a/libggml.so': 'x',
  'lib/arm64-v8a/libggml-base.so': 'x',
  'lib/arm64-v8a/libggml-cpu.so': 'x',
  'lib/arm64-v8a/libc++_shared.so': 'x',
  'lib/arm64-v8a/libomp.so': 'x',
  'assets/public/sbom.json': SBOM,
  'assets/public/assets/index-AAA.js': 'js',
  'classes.dex': 'dex',
};
const without = (o: Record<string, string>, k: string) => Object.fromEntries(Object.entries(o).filter(([n]) => n !== k));
const NATIVE = ['whisper.cpp', 'ggml', 'libc++_shared', 'libomp'];
const checks = (files: Record<string, string>, d = doc(NATIVE), embedded = SBOM) => verifyApk(apk(files), d, embedded).map((f) => f.check);

describe('the inventory against the package it describes (spec 008 SC-004; convergence)', () => {
  it('accepts a package whose native libraries, bundled web files and built-in copy are all accounted for', () => {
    expect(checks(GOOD)).toEqual([]);
  });

  it('names a native library in the package that the inventory does not list', () => {
    expect(checks({ ...GOOD, 'lib/arm64-v8a/libsurprise.so': 'x' })).toEqual(['native libraries']);
    expect(checks(GOOD, doc(['whisper.cpp', 'ggml', 'libomp']))).toContain('native libraries'); // libc++ is in the package, not in the file
  });

  it('names a native component that the inventory lists but the package does not hold', () => {
    expect(checks(without(GOOD, 'lib/arm64-v8a/libomp.so'))).toEqual(['native libraries']);
  });

  it('refuses a package whose built-in copy is not the document it was made with', () => {
    expect(checks({ ...GOOD, 'assets/public/sbom.json': '{"other":true}\n' })).toEqual(['built-in copy']);
    expect(checks(without(GOOD, 'assets/public/sbom.json'))).toEqual(['built-in copy']);
  });

  it('refuses a package whose web bundle is not the one the inventory was made from, in either direction', () => {
    expect(checks({ ...without(GOOD, 'assets/public/assets/index-AAA.js'), 'assets/public/assets/index-BBB.js': 'js' })).toEqual(['web bundle']);
    expect(checks({ ...GOOD, 'assets/public/assets/web-CCC.js': 'js' })).toEqual(['web bundle']);
  });

  // Convergence 2026-12-13: the release package holds the Antonio font files, which nothing tied to the inventory.
  it('refuses font files in the package that no font in the inventory accounts for, and a font listed that the package does not hold', () => {
    const FONT = { ...GOOD, 'assets/public/assets/antonio-latin-700-normal-AAA.woff2': 'f', 'assets/public/assets/antonio-latin-700-normal-AAA.woff': 'f' };
    expect(checks(FONT, doc(NATIVE, 'assets/index-AAA.js', ['@fontsource/antonio']))).toEqual([]);
    expect(checks(FONT)).toEqual(['fonts']); // font files, no font in the inventory
    expect(checks(GOOD, doc(NATIVE, 'assets/index-AAA.js', ['@fontsource/antonio']))).toEqual(['fonts']); // a font listed, none in the package
  });

  it('refuses a document that does not say which bundle it was made from', () => {
    const d = doc(NATIVE);
    d.metadata.component.properties = [];
    expect(checks(GOOD, d)).toEqual(['web bundle']);
  });
});
