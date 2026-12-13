import { describe, it, expect } from 'vitest';
import { buildBom, finalizeBom, verifyBom, validateSchema } from '../sbom/bom';
import type { Item } from '../sbom/types';
import type { BuildInfo } from '../sbom/build-info';

const info: BuildInfo = { versionName: '0.0.3-dev', versionCode: 8, builtAt: '2026-12-12T20:30:15Z', revision: 'a'.repeat(40), treeClean: true, signed: true, warnings: [] };
const items: Item[] = [
  { name: 'appcompat', group: 'androidx.appcompat', version: '1.7.1', purl: 'pkg:maven/androidx.appcompat/appcompat@1.7.1', licenses: ['Apache-2.0'], source: ['android'] },
  { name: 'react', version: '19.3.1', purl: 'pkg:npm/react@19.3.1', licenses: ['MIT'], source: ['web'] },
  { name: 'odd', version: '1.0.0', purl: 'pkg:npm/odd@1.0.0', licenses: [], source: ['web'] },
  { name: 'whisper.cpp', version: '1.9.6', purl: 'pkg:generic/whisper.cpp@1.9.6', licenses: ['MIT'], source: ['native'] },
  { name: 'ggml', version: '1.0.0', purl: 'pkg:generic/ggml@1.0.0', licenses: ['MIT'], source: ['native'] },
  { name: 'libc++_shared', group: 'android-ndk', version: '29.0.14206865', purl: 'pkg:generic/android-ndk/libc++_shared@29.0.14206865', licenses: ['Apache-2.0 WITH LLVM-exception'], source: ['native'] },
  { name: 'libomp', group: 'android-ndk', version: '29.0.14206865', purl: 'pkg:generic/android-ndk/libomp@29.0.14206865', licenses: ['Apache-2.0 WITH LLVM-exception'], source: ['native'] },
  { name: 'kb-whisper-base', group: 'KBLab', version: 'sha256:aead29b356bc', purl: 'pkg:generic/kb-whisper-base', licenses: ['Apache-2.0'], source: ['model'], type: 'machine-learning-model', optional: true, hashes: { sha256: 'a'.repeat(64) }, bytes: 55_295_450, url: 'https://example.test/model.bin' },
];
const SHA = 'f'.repeat(64);
const parse = (s: string) => JSON.parse(s);

describe('the embedded document (the one inside the app)', () => {
  const embedded = buildBom(info, items);
  const doc = parse(embedded.json);
  it('is CycloneDX 1.6 JSON and passes the schema', async () => {
    expect(doc.bomFormat).toBe('CycloneDX');
    expect(doc.specVersion).toBe('1.6');
    expect(await validateSchema(embedded.json)).toEqual([]);
  });
  it('identifies the application with its version name and code, UTC build time, revision and tree state', () => {
    expect(doc.metadata.timestamp).toBe('2026-12-12T20:30:15Z');
    const app = doc.metadata.component;
    expect(app).toMatchObject({ type: 'application', name: "Captain's Log", version: '0.0.3-dev' });
    const props = Object.fromEntries(app.properties.map((p: { name: string; value: string }) => [p.name, p.value]));
    expect(props).toMatchObject({ 'captainslog:versionCode': '8', 'captainslog:revision': 'a'.repeat(40), 'captainslog:treeClean': 'true', 'captainslog:signed': 'true' });
    expect(app.hashes).toBeUndefined(); // a package cannot hold its own checksum
  });
  it('lists the components with name, version, identifier, licence, and where each came from', () => {
    const c = doc.components.find((x: { name: string }) => x.name === 'appcompat');
    expect(c).toMatchObject({ group: 'androidx.appcompat', version: '1.7.1', purl: 'pkg:maven/androidx.appcompat/appcompat@1.7.1' });
    expect(c.licenses[0].license.id).toBe('Apache-2.0');
    expect(c.properties).toContainEqual({ name: 'captainslog:source', value: 'android' });
  });
  it('writes "unknown" for a missing licence, never leaves the component out, and counts them', () => {
    const c = doc.components.find((x: { name: string }) => x.name === 'odd');
    expect(c.licenses[0].license.name).toBe('unknown');
    expect(embedded.unknownLicences).toBe(1);
  });
  it('lists the speech models as optional data that is not installed with the app, with checksum, size and source', () => {
    const m = doc.components.find((x: { name: string }) => x.name === 'kb-whisper-base');
    expect(m).toMatchObject({ type: 'machine-learning-model', scope: 'optional' });
    expect(m.hashes).toContainEqual({ alg: 'SHA-256', content: 'a'.repeat(64) });
    expect(m.properties).toContainEqual({ name: 'captainslog:installedWithApp', value: 'false' });
    expect(m.properties).toContainEqual({ name: 'captainslog:sizeBytes', value: '55295450' });
    expect(m.externalReferences[0]).toMatchObject({ type: 'distribution', url: 'https://example.test/model.bin' });
  });
  it('keeps the engine\'s commit and source in their own fields, so its identifier stays short', () => {
    const w = parse(buildBom(info, [{ ...items[3]!, commit: 'b'.repeat(40), repository: 'https://github.com/ggml-org/whisper.cpp' }, ...items.filter((i) => i.name !== 'whisper.cpp')]).json).components.find((x: { name: string }) => x.name === 'whisper.cpp');
    expect(w.purl).toBe('pkg:generic/whisper.cpp@1.9.6');
    expect(w.properties).toContainEqual({ name: 'captainslog:commit', value: 'b'.repeat(40) });
    expect(w.externalReferences[0]).toMatchObject({ type: 'vcs', url: 'https://github.com/ggml-org/whisper.cpp' });
  });
  it('writes a licence that is an SPDX expression as one, and the document still passes the schema', async () => {
    const c = doc.components.find((x: { name: string }) => x.name === 'libomp');
    expect(c.licenses).toEqual([{ expression: 'Apache-2.0 WITH LLVM-exception' }]);
    expect(await validateSchema(embedded.json)).toEqual([]);
  });
  it('says which web files it was made from, sorted, so the build can check the package', () => {
    const d = parse(buildBom(info, items, ['assets/web-B.js', 'assets/index-A.js']).json);
    expect(d.metadata.component.properties).toContainEqual({ name: 'captainslog:webBundle', value: 'assets/index-A.js,assets/web-B.js' });
    expect(doc.metadata.component.properties.some((p: { name: string }) => p.name === 'captainslog:webBundle')).toBe(false); // none given: none written
  });
  it('is the same for the same inputs, byte for byte, apart from nothing', () => {
    expect(buildBom(info, items).json).toBe(embedded.json);
  });
  it('writes the build\'s warnings as notes, and none when there are none', () => {
    const noted = parse(buildBom({ ...info, warnings: ['a', 'b'] }, items).json).metadata.component.properties;
    expect(noted).toContainEqual({ name: 'captainslog:notes', value: 'a | b' });
    expect(doc.metadata.component.properties.some((p: { name: string }) => p.name === 'captainslog:notes')).toBe(false);
  });
  it('says so in the file when the source tree was not clean or the revision is unknown', () => {
    const dirty = parse(buildBom({ ...info, treeClean: false }, items).json).metadata.component.properties;
    expect(dirty).toContainEqual({ name: 'captainslog:treeClean', value: 'false' });
    const unknown = parse(buildBom({ ...info, revision: 'unknown', treeClean: null }, items).json).metadata.component.properties;
    expect(unknown).toContainEqual({ name: 'captainslog:revision', value: 'unknown' });
    expect(unknown.some((p: { name: string }) => p.name === 'captainslog:treeClean')).toBe(false);
  });
});

describe('the final document (beside the APK)', () => {
  const embedded = buildBom(info, items).json;
  it('is the embedded document plus the APK\'s SHA-256, and nothing else', () => {
    const fin = parse(finalizeBom(embedded, SHA));
    const emb = parse(embedded);
    expect(fin.metadata.component.hashes).toEqual([{ alg: 'SHA-256', content: SHA }]);
    delete fin.metadata.component.hashes;
    expect(fin).toEqual(emb);
  });
  it('refuses something that is not a SHA-256', () => {
    expect(() => finalizeBom(embedded, 'nope')).toThrow(/SHA-256/);
  });
  it('still passes the schema', async () => {
    expect(await validateSchema(finalizeBom(embedded, SHA))).toEqual([]);
  });
});

describe('what the build must refuse (FR-S02, FR-S07; contracts/bom-file.md)', () => {
  const ok = buildBom(info, items).json;
  const checks = (json: string, mode: 'embedded' | 'final' = 'embedded', apk?: string) => verifyBom(json, { info, mode, apkSha256: apk, modelCount: 1 }).map((f) => f.check);

  it('passes a complete embedded document and a complete final one', () => {
    expect(checks(ok)).toEqual([]);
    expect(checks(finalizeBom(ok, SHA), 'final', SHA)).toEqual([]);
  });
  it('rejects a document that is not valid against the schema, saying which check failed', async () => {
    const broken = ok.replace('"bomFormat": "CycloneDX"', '"bomFormat": "Other"');
    expect((await validateSchema(broken)).length).toBeGreaterThan(0);
    const unknownField = JSON.stringify({ ...parse(ok), bogus: 1 });
    expect((await validateSchema(unknownField)).length).toBeGreaterThan(0);
    expect((await validateSchema('not json')).length).toBeGreaterThan(0);
  });
  it('rejects a version name or code that differs from build.gradle\'s', () => {
    const d = parse(ok);
    d.metadata.component.version = '9.9.9';
    expect(checks(JSON.stringify(d))).toContain('version name');
    const e = parse(ok);
    e.metadata.component.properties = e.metadata.component.properties.map((p: { name: string; value: string }) => (p.name === 'captainslog:versionCode' ? { ...p, value: '99' } : p));
    expect(checks(JSON.stringify(e))).toContain('version code');
  });
  it('rejects a time that is not UTC', () => {
    const d = parse(ok);
    d.metadata.timestamp = '2026-12-12T20:30:15+01:00';
    expect(checks(JSON.stringify(d))).toContain('build time (UTC)');
  });
  it('rejects a revision that is neither a commit nor "unknown"', () => {
    const d = parse(ok);
    d.metadata.component.properties = d.metadata.component.properties.map((p: { name: string; value: string }) => (p.name === 'captainslog:revision' ? { ...p, value: 'main' } : p));
    expect(checks(JSON.stringify(d))).toContain('source revision');
  });
  it('rejects an empty component list, and one without the engine or the models', () => {
    const d = parse(ok);
    d.components = [];
    expect(checks(JSON.stringify(d))).toContain('components');
    const noEngine = parse(buildBom(info, items.filter((i) => i.name !== 'whisper.cpp')).json);
    expect(checks(JSON.stringify(noEngine))).toContain('speech engine');
    const noRuntime = parse(buildBom(info, items.filter((i) => i.name !== 'libomp')).json);
    expect(checks(JSON.stringify(noRuntime))).toContain('speech engine');
    const noModels = parse(buildBom(info, items.filter((i) => i.source[0] !== 'model')).json);
    expect(checks(JSON.stringify(noModels))).toContain('downloadable models');
    const noWeb = parse(buildBom(info, items.filter((i) => i.source[0] !== 'web')).json);
    expect(checks(JSON.stringify(noWeb))).toContain('web libraries');
    const noAndroid = parse(buildBom(info, items.filter((i) => i.source[0] !== 'android')).json);
    expect(checks(JSON.stringify(noAndroid))).toContain('Android libraries');
  });
  it('rejects tools that only build or test the app, listed as if they were in it', () => {
    for (const name of ['vite', 'vitest', 'typescript', 'eslint', '@types/react', '@capacitor/cli']) {
      const [group, n] = name.startsWith('@') ? [name.split('/')[0], name.split('/')[1]!] : [undefined, name];
      const d = buildBom(info, [...items, { name: n, group, version: '1.0.0', purl: `pkg:npm/${name}@1.0.0`, licenses: ['MIT'], source: ['web'] }]).json;
      expect(checks(d), name).toContain('build or test tools');
    }
  });
  it('rejects a final document with no checksum, a wrong one, or one that is not the APK\'s', () => {
    expect(checks(ok, 'final', SHA)).toContain('APK checksum');
    expect(checks(finalizeBom(ok, SHA), 'final', 'e'.repeat(64))).toContain('APK checksum');
    expect(checks(finalizeBom(ok, SHA), 'final', undefined)).toContain('APK checksum');
  });
  it('rejects an embedded document that already carries a checksum, since a package cannot know its own', () => {
    expect(checks(finalizeBom(ok, SHA))).toContain('no package checksum inside the app');
  });
  it('rejects text that is not JSON', () => {
    expect(checks('{not json')).toContain('readable JSON');
  });
});
