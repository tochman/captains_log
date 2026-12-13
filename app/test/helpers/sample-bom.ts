/** A small, fictional bill of materials in the shape the build writes (CycloneDX 1.6 JSON). */
type Prop = { name: string; value: string };
const lic = (id?: string) => (id ? [{ license: { id } }] : [{ license: { name: 'unknown' } }]);
const comp = (o: { name: string; group?: string; version: string; purl: string; licence?: string; source: string; type?: string; props?: Prop[] }) => ({
  type: o.type ?? 'library',
  group: o.group,
  name: o.name,
  version: o.version,
  purl: o.purl,
  licenses: lic(o.licence),
  properties: [{ name: 'captainslog:source', value: o.source }, ...(o.props ?? [])],
});

export function sampleBom(o: { treeClean?: 'true' | 'false' | null; notes?: string } = {}) {
  const treeClean = o.treeClean === undefined ? 'true' : o.treeClean;
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      timestamp: '2026-12-12T20:30:15Z',
      component: {
        type: 'application',
        name: "Captain's Log",
        version: '0.0.3-test',
        properties: [
          { name: 'captainslog:versionCode', value: '8' },
          { name: 'captainslog:revision', value: 'a'.repeat(40) },
          ...(treeClean === null ? [] : [{ name: 'captainslog:treeClean', value: treeClean }]),
          { name: 'captainslog:signed', value: 'true' },
          ...(o.notes ? [{ name: 'captainslog:notes', value: o.notes }] : []),
        ],
      },
    },
    components: [
      comp({ group: 'androidx.appcompat', name: 'appcompat', version: '1.7.1', purl: 'pkg:maven/androidx.appcompat/appcompat@1.7.1', licence: 'Apache-2.0', source: 'android' }),
      comp({ group: '@capacitor', name: 'app', version: '8.1.2', purl: 'pkg:npm/%40capacitor/app@8.1.2', licence: 'MIT', source: 'android,web' }),
      comp({ name: 'react', version: '19.3.1', purl: 'pkg:npm/react@19.3.1', licence: 'MIT', source: 'web' }),
      comp({ name: 'odd', version: '1.0.0', purl: 'pkg:npm/odd@1.0.0', source: 'web' }),
      { ...comp({ name: 'twice', version: '2.0.0', purl: 'pkg:npm/twice@2.0.0', source: 'web' }), licenses: [{ license: { id: 'MIT' } }, { license: { name: 'Eclipse Public License' } }] },
      { ...comp({ group: 'android-ndk', name: 'libomp', version: '29', purl: 'pkg:generic/android-ndk/libomp@29', source: 'native' }), licenses: [{ expression: 'Apache-2.0 WITH LLVM-exception' }] },
      comp({ name: 'whisper.cpp', version: '1.9.6', purl: 'pkg:generic/whisper.cpp@1.9.6', licence: 'MIT', source: 'native' }),
      comp({ group: '@fontsource', name: 'antonio', version: '5.3.1', purl: 'pkg:npm/%40fontsource/antonio@5.3.1', licence: 'OFL-1.1', source: 'font' }),
      comp({
        group: 'KBLab',
        name: 'kb-whisper-base/ggml-model-q5_0.bin',
        version: 'sha256:aead29b356bc',
        purl: 'pkg:generic/KBLab/kb-whisper-base@sha256:aead29b356bc',
        licence: 'Apache-2.0',
        source: 'model',
        type: 'machine-learning-model',
        props: [
          { name: 'captainslog:installedWithApp', value: 'false' },
          { name: 'captainslog:sizeBytes', value: '55295450' },
        ],
      }),
    ],
  };
}
