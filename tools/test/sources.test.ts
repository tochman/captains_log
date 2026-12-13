import { describe, it, expect } from 'vitest';
import { androidItems } from '../sbom/sources/android';
import { webItems } from '../sbom/sources/web';
import { nativeItems } from '../sbom/sources/native';
import { modelItems } from '../sbom/sources/models';
import { mergeItems } from '../sbom/merge';
import { CATALOGUE } from '../../app/src/transcribe/catalogue';

const gradleBom = {
  components: [
    { type: 'library', group: 'androidx.appcompat', name: 'appcompat', version: '1.7.1', purl: 'pkg:maven/androidx.appcompat/appcompat@1.7.1?type=aar', licenses: [{ license: { id: 'Apache-2.0' } }] },
    { type: 'library', group: 'org.jetbrains.kotlin', name: 'kotlin-stdlib', version: '2.0.21', purl: 'pkg:maven/org.jetbrains.kotlin/kotlin-stdlib@2.0.21?type=jar', licenses: [{ license: { name: 'The Apache Software License, Version 2.0' } }] },
    { type: 'library', group: 'com.example', name: 'no-licence', version: '1.0', purl: 'pkg:maven/com.example/no-licence@1.0?type=jar' },
    { type: 'library', group: 'android', name: 'capacitor-app', version: 'unspecified', purl: 'pkg:maven/android/capacitor-app@unspecified?project_path=%3Acapacitor-app' },
    { type: 'library', group: 'android', name: 'capacitor-cordova-android-plugins', version: 'unspecified', purl: 'pkg:maven/android/capacitor-cordova-android-plugins@unspecified?project_path=%3Acapacitor-cordova-android-plugins' },
  ],
};
const npm = (name: string) => (name === '@capacitor/app' ? { name, version: '8.1.2', licenses: ['MIT'] } : null);

describe('the Android libraries (R1)', () => {
  const items = androidItems(gradleBom, npm);
  it('keeps name, version, identifier and licence, marked as Android', () => {
    const a = items.find((i) => i.name === 'appcompat')!;
    expect(a).toMatchObject({ group: 'androidx.appcompat', version: '1.7.1', licenses: ['Apache-2.0'], source: ['android'] });
    expect(a.purl).toContain('pkg:maven/androidx.appcompat/appcompat@1.7.1');
  });
  it('keeps a licence that is only a name, as a name', () => {
    expect(items.find((i) => i.name === 'kotlin-stdlib')!.licenses).toEqual(['The Apache Software License, Version 2.0']);
  });
  it('lists a component with no licence, with none, so it can be reported as unknown', () => {
    expect(items.find((i) => i.name === 'no-licence')!.licenses).toEqual([]);
  });
  it('reports a local Capacitor project under its npm package, with that package\'s version and licence', () => {
    const c = items.find((i) => i.name === 'app' && i.group === '@capacitor')!;
    expect(c).toMatchObject({ version: '8.1.2', licenses: ['MIT'], source: ['android'] });
    expect(c.purl).toBe('pkg:npm/%40capacitor/app@8.1.2');
    expect(items.some((i) => i.name === 'capacitor-app')).toBe(false);
  });
  it('leaves out the project that Capacitor generates and that has no code of its own', () => {
    expect(items.some((i) => i.name.includes('cordova-android-plugins'))).toBe(false);
  });
  it('fails with a reason when a Capacitor project cannot be matched to a package', () => {
    expect(() => androidItems({ components: [{ type: 'library', group: 'android', name: 'capacitor-other', version: 'unspecified' }] }, npm)).toThrow(/capacitor-other/);
  });
  it('fails when the Gradle output has no components at all', () => {
    expect(() => androidItems({ components: [] }, npm)).toThrow(/no components/i);
    expect(() => androidItems({}, npm)).toThrow(/no components/i);
  });
});

describe('the web libraries that are in the bundle (R2)', () => {
  const items = webItems([
    { name: 'react', version: '19.3.1', licenses: ['MIT'] },
    { name: '@capacitor/app', version: '8.1.2', licenses: ['MIT'] },
    { name: '@fontsource/antonio', version: '5.3.1', licenses: ['OFL-1.1'] },
    { name: 'odd', version: '1.0.0', licenses: [] },
    { name: 'dual', version: '1.0.0', licenses: ['MIT', 'Apache-2.0'] },
  ]);
  it('has name, version, npm identifier and licence for each', () => {
    expect(items.find((i) => i.name === 'react')).toMatchObject({ version: '19.3.1', licenses: ['MIT'], source: ['web'], purl: 'pkg:npm/react@19.3.1' });
    expect(items.find((i) => i.name === 'app')).toMatchObject({ group: '@capacitor', purl: 'pkg:npm/%40capacitor/app@8.1.2' });
  });
  it('files a font package under fonts, once', () => {
    expect(items.filter((i) => i.name === 'antonio')).toHaveLength(1);
    expect(items.find((i) => i.name === 'antonio')!.source).toEqual(['font']);
  });
  it('lists a package with no licence, with none, and one with two with both', () => {
    expect(items.find((i) => i.name === 'odd')!.licenses).toEqual([]);
    expect(items.find((i) => i.name === 'dual')!.licenses).toEqual(['MIT', 'Apache-2.0']);
  });
});

describe('the speech engine (R3)', () => {
  const items = nativeItems({ whisperVersion: '1.9.6', whisperCommit: 'b'.repeat(40), ggmlVersion: '1.0.0', license: 'MIT', ndkVersion: '29.0.14206865' });
  it('lists whisper.cpp and ggml, each at the pinned commit, with their licence, as native code', () => {
    expect(items.map((i) => i.name)).toEqual(['whisper.cpp', 'ggml', 'libc++_shared', 'libomp']);
    for (const i of items.slice(0, 2)) expect(i).toMatchObject({ licenses: ['MIT'], source: ['native'] });
    expect(items[0]!.version).toBe('1.9.6');
    expect(items[0]).toMatchObject({ purl: 'pkg:generic/whisper.cpp@1.9.6', commit: 'b'.repeat(40), repository: 'https://github.com/ggml-org/whisper.cpp' });
    expect(items[1]!.version).toBe('1.0.0');
  });
  it('lists them by version only, when the commit cannot be read', () => {
    expect(nativeItems({ whisperVersion: '1.9.6', whisperCommit: null, ggmlVersion: '1.0.0', license: 'MIT', ndkVersion: '29.0.14206865' })[0]!.commit).toBeUndefined();
  });
});

describe('the downloadable speech models (R4)', () => {
  const items = modelItems(CATALOGUE);
  it('has one entry for each model in the app\'s own catalogue, with its checksum, size, source and licence', () => {
    expect(items).toHaveLength(CATALOGUE.length);
    for (const m of CATALOGUE) {
      const i = items.find((x) => x.hashes?.sha256 === m.sha256)!;
      expect(i, m.id).toBeDefined();
      expect(i).toMatchObject({ bytes: m.bytes, url: m.url, licenses: [m.license], source: ['model'], type: 'machine-learning-model', optional: true });
    }
  });
});

describe('merging the sources', () => {
  const item = (o: Partial<Parameters<typeof mergeItems>[0][number]>) => ({ name: 'x', version: '1', purl: 'pkg:npm/x@1', licenses: [], source: ['web'] as never, ...o });
  it('lists a package once, with both of its parts, when the same package is in the web bundle and in Android', () => {
    const merged = mergeItems([item({ source: ['web'], licenses: ['MIT'] }), item({ source: ['android'] })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.source).toEqual(['android', 'web']);
    expect(merged[0]!.licenses).toEqual(['MIT']);
  });
  it('keeps different packages apart, and sorts so the file is the same every time', () => {
    const merged = mergeItems([item({ name: 'b', purl: 'pkg:npm/b@1' }), item({ name: 'a', purl: 'pkg:npm/a@1' })]);
    expect(merged.map((i) => i.name)).toEqual(['a', 'b']);
  });
});

describe('the native runtimes the engine needs (spec 008 convergence, SC-004)', () => {
  const items = nativeItems({ whisperVersion: '1.9.6', whisperCommit: null, ggmlVersion: '1.0.0', license: 'MIT', ndkVersion: '29.0.14206865' });
  it('lists the C++ runtime and the OpenMP runtime that are in the package, at the NDK version, with their licence', () => {
    expect(items.map((i) => i.name)).toEqual(['whisper.cpp', 'ggml', 'libc++_shared', 'libomp']);
    for (const i of items.slice(2)) expect(i).toMatchObject({ version: '29.0.14206865', licenses: ['Apache-2.0 WITH LLVM-exception'], source: ['native'] });
    expect(items[2]!.purl).toBe('pkg:generic/android-ndk/libc++_shared@29.0.14206865');
  });
});

describe('what the Android list leaves out and keeps (convergence)', () => {
  it('leaves out metadata-only entries that carry no code in the package', () => {
    const items = androidItems(
      { components: [
        { type: 'library', group: 'androidx.annotation', name: 'annotation', version: '1.8.1', purl: 'pkg:maven/androidx.annotation/annotation@1.8.1?type=pom' },
        { type: 'library', group: 'androidx.annotation', name: 'annotation-jvm', version: '1.8.1', purl: 'pkg:maven/androidx.annotation/annotation-jvm@1.8.1?type=jar' },
      ] },
      () => null,
    );
    expect(items.map((i) => i.name)).toEqual(['annotation-jvm']);
  });
  it('keeps every licence a component declares', () => {
    const [i] = androidItems({ components: [{ type: 'library', group: 'g', name: 'n', version: '1', purl: 'pkg:maven/g/n@1', licenses: [{ license: { id: 'Apache-2.0' } }, { license: { name: 'Eclipse Public License' } }] }] }, () => null);
    expect(i!.licenses).toEqual(['Apache-2.0', 'Eclipse Public License']);
  });
  it('merges the licences found in two places into one list', () => {
    const merged = mergeItems([
      { name: 'x', version: '1', purl: 'pkg:npm/x@1', licenses: ['MIT'], source: ['web'] },
      { name: 'x', version: '1', purl: 'pkg:npm/x@1', licenses: ['Apache-2.0', 'MIT'], source: ['android'] },
    ]);
    expect(merged[0]!.licenses).toEqual(['MIT', 'Apache-2.0']);
  });
});
