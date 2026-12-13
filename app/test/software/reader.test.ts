import { describe, it, expect, vi } from 'vitest';
import { parseSoftwareInfo, readSoftwareInfo } from '../../src/software/reader';
import { sampleBom } from '../helpers/sample-bom';

describe('reading the bill of materials built into the app (spec 008 FR-S10, FR-S12, FR-S15)', () => {
  const info = parseSoftwareInfo(sampleBom())!;

  it('has the build information from the file\'s own metadata', () => {
    expect(info.build).toEqual({ versionName: '0.0.3-test', versionCode: 8, builtAt: '2026-12-12T20:30:15Z', revision: 'a'.repeat(40), treeClean: true, signed: true, notes: [] });
  });
  it('groups the components by where they come from, in a fixed order, with plain titles', () => {
    expect(info.groups.map((g) => g.title)).toEqual(['Android libraries', 'Web libraries', 'Speech engine', 'Fonts', 'Downloadable speech models']);
  });
  it('shows name, version, identifier and licence, for Maven and npm names alike', () => {
    const android = info.groups[0]!.rows;
    expect(android[0]).toMatchObject({ name: 'androidx.appcompat:appcompat', version: '1.7.1', identifier: 'pkg:maven/androidx.appcompat/appcompat@1.7.1', licence: 'Apache-2.0' });
    expect(android[1]).toMatchObject({ name: '@capacitor/app', licence: 'MIT' });
    expect(info.groups[1]!.rows[0]).toMatchObject({ name: 'react', identifier: 'pkg:npm/react@19.3.1' });
  });
  it('files a package that is in both Android and the web bundle once, and says it is in both', () => {
    const rows = info.groups.flatMap((g) => g.rows).filter((r) => r.name === '@capacitor/app');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.also).toBe('web');
  });
  it('says "unknown" for a licence the component does not give', () => {
    expect(info.groups.flatMap((g) => g.rows).find((r) => r.name === 'odd')!.licence).toBe('unknown');
  });
  it('shows every licence a component declares, and an expression as written', () => {
    const rows = info.groups.flatMap((g) => g.rows);
    expect(rows.find((r) => r.name === 'twice')!.licence).toBe('MIT, Eclipse Public License');
    expect(rows.find((r) => r.name === 'android-ndk/libomp')!.licence).toBe('Apache-2.0 WITH LLVM-exception');
  });
  it('shows the speech models with their size, as not installed with the app', () => {
    const m = info.groups[4]!.rows[0]!;
    expect(m.note).toMatch(/55 MB/);
    expect(m.note).toMatch(/not installed with the app/i);
  });
  it('reads what the build had to say about itself, and nothing when it said nothing', () => {
    expect(parseSoftwareInfo(sampleBom({ notes: 'the source revision is unknown (no readable source history)' }))!.build.notes).toEqual(['the source revision is unknown (no readable source history)']);
    expect(parseSoftwareInfo(sampleBom({ notes: 'a | b' }))!.build.notes).toEqual(['a', 'b']);
    expect(info.build.notes).toEqual([]);
  });
  it('reads a tree that is not clean and an unknown one', () => {
    expect(parseSoftwareInfo(sampleBom({ treeClean: 'false' }))!.build.treeClean).toBe(false);
    expect(parseSoftwareInfo(sampleBom({ treeClean: null }))!.build.treeClean).toBeNull();
  });
  it('reads nothing from a document that is not a bill of materials, rather than inventing values', () => {
    expect(parseSoftwareInfo({})).toBeNull();
    expect(parseSoftwareInfo({ bomFormat: 'Other' })).toBeNull();
    expect(parseSoftwareInfo({ ...sampleBom(), metadata: {} })).toBeNull();
    expect(parseSoftwareInfo(null)).toBeNull();
    expect(parseSoftwareInfo('text')).toBeNull();
  });
});

describe('fetching it from the app\'s own files', () => {
  const ok = (body: unknown, type = 'application/json') => ({ ok: true, headers: { get: () => type }, json: async () => body }) as unknown as Response;
  it('asks for /sbom.json and nothing else, with no network involved', async () => {
    const fetchImpl = vi.fn(async () => ok(sampleBom()));
    expect((await readSoftwareInfo(fetchImpl))!.build.versionName).toBe('0.0.3-test');
    expect(fetchImpl).toHaveBeenCalledWith('/sbom.json', { cache: 'no-store' });
  });
  it('is null for a build without the file: a missing file, a page served in its place, a damaged file, a failed read', async () => {
    expect(await readSoftwareInfo(async () => ({ ok: false, headers: { get: () => '' } }) as unknown as Response)).toBeNull();
    expect(await readSoftwareInfo(async () => ok({}, 'text/html'))).toBeNull();
    expect(await readSoftwareInfo(async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => { throw new Error('bad'); } }) as unknown as Response)).toBeNull();
    expect(await readSoftwareInfo(async () => { throw new Error('offline'); })).toBeNull();
  });
});
