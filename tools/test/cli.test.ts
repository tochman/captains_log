import { describe, it, expect, vi } from 'vitest';
import { run, type Deps } from '../sbom/run';
import { CATALOGUE } from '../../app/src/transcribe/catalogue';
import { makeZip } from './helpers/zip-writer';

const REV = 'c'.repeat(40);
const GRADLE = 'versionCode 8\nversionName "0.0.3-dev"\n';
const SECRET_ENV = { OPENAI_API_KEY: 'sk-planted-secret', GOOGLE_CLIENT_SECRET: 'planted-google-secret', HOME: '/Users/planted-name' };
const gradleBom = {
  components: [
    { type: 'library', group: 'androidx.appcompat', name: 'appcompat', version: '1.7.1', purl: 'pkg:maven/androidx.appcompat/appcompat@1.7.1', licenses: [{ license: { id: 'Apache-2.0' } }] },
    { type: 'library', group: 'android', name: 'capacitor-app', version: 'unspecified', purl: 'pkg:maven/android/capacitor-app@unspecified' },
  ],
};
const web = { bundle: ['assets/index-AAA.js'], packages: [{ name: 'react', version: '19.3.1', licenses: ['MIT'] }] };

/** An APK that holds what the embedded document says it should: the native libraries, the bundle and the built-in copy. */
const apkFor = (embedded: string, over: Record<string, string> = {}) =>
  makeZip(Object.fromEntries(Object.entries({
    'lib/arm64-v8a/libwhisper_v8fp16_va.so': 'x', 'lib/arm64-v8a/libggml.so': 'x', 'lib/arm64-v8a/libggml-base.so': 'x', 'lib/arm64-v8a/libggml-cpu.so': 'x',
    'lib/arm64-v8a/libc++_shared.so': 'x', 'lib/arm64-v8a/libomp.so': 'x',
    'assets/public/sbom.json': embedded, 'assets/public/assets/index-AAA.js': 'js', 'classes.dex': 'dex', ...over,
  }).map(([k, v]) => [k, { data: v, deflate: true }])));

function setup(over: { files?: Record<string, string | Buffer>; git?: Record<string, string | null>; omit?: string[] } = {}) {
  const files = new Map<string, string | Buffer>(
    Object.entries({
      '/r/app/android/app/build.gradle': GRADLE,
      '/b/android-bom.json': JSON.stringify(gradleBom),
      '/b/web.json': JSON.stringify(web),
      '/r/third_party/whisper.cpp/LICENSE': 'MIT License\n\nCopyright (c) 2023-2026 The ggml authors\n',
      '/r/third_party/whisper.cpp/CMakeLists.txt': 'set(WHISPER_VERSION_MAJOR 1)\nset(WHISPER_VERSION_MINOR 9)\nset(WHISPER_VERSION_PATCH 6)\n',
      '/r/third_party/whisper.cpp/ggml/CMakeLists.txt': 'set(GGML_VERSION_MAJOR 1)\nset(GGML_VERSION_MINOR 0)\nset(GGML_VERSION_PATCH 0)\n',
      '/r/app/node_modules/@capacitor/app/package.json': JSON.stringify({ name: '@capacitor/app', version: '8.1.2', license: 'MIT' }),
            ...over.files,
    }),
  );
  for (const o of over.omit ?? []) files.delete(o);
  const written: string[] = [];
  const removed: string[] = [];
  const logs: string[] = [];
  const deps: Deps = {
    read: (p) => {
      const v = files.get(p);
      if (v === undefined) throw new Error(`ENOENT ${p}`);
      return typeof v === 'string' ? v : v.toString('utf8');
    },
    readBytes: (p) => {
      const v = files.get(p);
      if (v === undefined) throw new Error(`ENOENT ${p}`);
      return Buffer.isBuffer(v) ? v : Buffer.from(v);
    },
    write: (p, t) => void (files.set(p, t), written.push(p)),
    remove: (p) => void (files.delete(p), removed.push(p)),
    git: (args, cwd) => ({ 'rev-parse HEAD': REV, 'status --porcelain': '', ...over.git }[args.join(' ')] ?? (cwd ? null : null)),
    now: () => new Date('2026-12-12T20:30:15Z'),
    log: (m) => void logs.push(m),
  };
  const putApk = (over: Record<string, string> = {}) => void files.set('/b/app-release.apk', apkFor(files.get('/b/sbom.json') as string, over));
  return { deps, files, written, removed, logs, putApk };
}
const embeddedArgs = ['embedded', '--repo', '/r', '--gradle', '/r/app/android/app/build.gradle', '--signed', 'true', '--android-bom', '/b/android-bom.json', '--web', '/b/web.json', '--ndk', '29.0.14206865', '--out', '/b/sbom.json'];

describe('the generator (spec 008 FR-S01, FR-S07, FR-S08)', () => {
  it('writes the embedded document from the four sources, and says what it wrote', async () => {
    const s = setup();
    expect(await run(embeddedArgs, s.deps)).toBe(0);
    const doc = JSON.parse(s.files.get('/b/sbom.json') as string);
    const names = doc.components.map((c: { name: string }) => c.name);
    expect(names).toEqual(expect.arrayContaining(['appcompat', 'react', 'app', 'whisper.cpp', 'ggml']));
    expect(doc.components.filter((c: { type: string }) => c.type === 'machine-learning-model')).toHaveLength(CATALOGUE.length);
    expect(doc.metadata.component.version).toBe('0.0.3-dev');
    expect(s.logs.join('\n')).toMatch(/components/);
  });

  it('writes the final document beside the APK with the APK\'s own SHA-256, computed here', async () => {
    const s = setup();
    await run(embeddedArgs, s.deps);
    s.putApk();
    const code = await run(['final', '--embedded', '/b/sbom.json', '--apk', '/b/app-release.apk', '--out', '/b/app-release.cdx.json'], s.deps);
    expect(code).toBe(0);
    const doc = JSON.parse(s.files.get('/b/app-release.cdx.json') as string);
    const { createHash } = await import('node:crypto');
    const expected = createHash('sha256').update(s.files.get('/b/app-release.apk') as Buffer).digest('hex');
    expect(doc.metadata.component.hashes).toEqual([{ alg: 'SHA-256', content: expected }]);
  });

  it('fails, naming the check, and leaves no file behind when the Gradle output has no components', async () => {
    const s = setup({ files: { '/b/android-bom.json': JSON.stringify({ components: [] }) } });
    expect(await run(embeddedArgs, s.deps)).toBe(1);
    expect(s.written).toEqual([]);
    expect(s.logs.join('\n')).toMatch(/no components/i);
  });

  it('fails when a source is missing, and says which', async () => {
    const s = setup({ omit: ['/b/web.json'] });
    expect(await run(embeddedArgs, s.deps)).toBe(1);
    expect(s.logs.join('\n')).toContain('/b/web.json');
    expect(s.written).toEqual([]);
  });

  it('removes a stale bill of materials when the final step fails, so an old file is never taken for this build\'s', async () => {
    const s = setup({ files: { '/b/app-release.cdx.json': 'old file' } });
    expect(await run(['final', '--embedded', '/b/missing.json', '--apk', '/b/app-release.apk', '--out', '/b/app-release.cdx.json'], s.deps)).toBe(1);
    expect(s.removed).toContain('/b/app-release.cdx.json');
    expect(s.files.has('/b/app-release.cdx.json')).toBe(false);
  });

  it('fails the final step when the embedded document is not valid, or the APK cannot be read', async () => {
    const s = setup({ files: { '/b/bad.json': '{"bomFormat":"CycloneDX"}' } });
    expect(await run(['final', '--embedded', '/b/bad.json', '--apk', '/b/app-release.apk', '--out', '/b/o.json'], s.deps)).toBe(1);
    const t = setup();
    await run(embeddedArgs, t.deps);
    expect(await run(['final', '--embedded', '/b/sbom.json', '--apk', '/b/nope.apk', '--out', '/b/o.json'], t.deps)).toBe(1);
    expect(t.files.has('/b/o.json')).toBe(false);
  });

  it('warns, and still builds, when there is no source history', async () => {
    const s = setup({ git: { 'rev-parse HEAD': null, 'status --porcelain': null } });
    expect(await run(embeddedArgs, s.deps)).toBe(0);
    expect(s.logs.join('\n')).toMatch(/warning.*revision/i);
    expect(JSON.parse(s.files.get('/b/sbom.json') as string).metadata.component.properties).toContainEqual({ name: 'captainslog:revision', value: 'unknown' });
  });

  it('counts the components with no licence, as a warning', async () => {
    const s = setup({ files: { '/b/web.json': JSON.stringify({ ...web, packages: [{ name: 'odd', version: '1.0.0', licenses: [] }] }) } });
    await run(embeddedArgs, s.deps);
    expect(s.logs.join('\n')).toMatch(/1 component.* no licence/i);
  });

  it('has none of the planted secrets in anything it writes, whatever the environment holds', async () => {
    vi.stubEnv('OPENAI_API_KEY', SECRET_ENV.OPENAI_API_KEY);
    vi.stubEnv('GOOGLE_CLIENT_SECRET', SECRET_ENV.GOOGLE_CLIENT_SECRET);
    const s = setup({ files: { '/r/.env': 'OPENAI_API_KEY=sk-planted-secret\n', '/home/.config/captains-log/release-signing.properties': 'storePassword=planted-password\n', '/r/server/data/journal.db': 'Dear diary, a fictional private sentence.' } });
    await run(embeddedArgs, s.deps);
    s.putApk();
    await run(['final', '--embedded', '/b/sbom.json', '--apk', '/b/app-release.apk', '--out', '/b/app-release.cdx.json'], s.deps);
    const out = [s.files.get('/b/sbom.json'), s.files.get('/b/app-release.cdx.json'), ...s.logs].join('\n');
    for (const secret of ['sk-planted-secret', 'planted-google-secret', 'planted-password', 'planted-name', 'fictional private sentence']) expect(out).not.toContain(secret);
    vi.unstubAllEnvs();
  });

  it('says how to use it, and fails, for an unknown command', async () => {
    const s = setup();
    expect(await run(['bogus'], s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/usage/i);
  });

  it('writes the build information on its own, for the build to share between the two steps', async () => {
    const s = setup();
    expect(await run(['build-info', '--repo', '/r', '--gradle', '/r/app/android/app/build.gradle', '--signed', 'false', '--out', '/b/build-info.json'], s.deps)).toBe(0);
    expect(JSON.parse(s.files.get('/b/build-info.json') as string)).toMatchObject({ versionName: '0.0.3-dev', versionCode: 8, builtAt: '2026-12-12T20:30:15Z', revision: REV, signed: false });
  });

  it('uses that shared build information, rather than asking again, when it is given', async () => {
    const s = setup();
    await run(['build-info', '--repo', '/r', '--gradle', '/r/app/android/app/build.gradle', '--signed', 'true', '--out', '/b/build-info.json'], s.deps);
    s.deps.now = () => new Date('2030-01-01T00:00:00Z'); // a later clock must not change the build's time
    await run(['embedded', '--repo', '/r', '--build-info', '/b/build-info.json', '--android-bom', '/b/android-bom.json', '--web', '/b/web.json', '--ndk', '29.0.14206865', '--out', '/b/sbom.json'], s.deps);
    expect(JSON.parse(s.files.get('/b/sbom.json') as string).metadata.timestamp).toBe('2026-12-12T20:30:15Z');
  });

  it('fails, saying why, when the vendored engine is not the licence this file declares, or its version cannot be read', async () => {
    const licence = setup({ files: { '/r/third_party/whisper.cpp/LICENSE': 'Some other licence' } });
    expect(await run(embeddedArgs, licence.deps)).toBe(1);
    expect(licence.logs.join('\n')).toMatch(/licence/i);
    const version = setup({ files: { '/r/third_party/whisper.cpp/CMakeLists.txt': 'project(x)' } });
    expect(await run(embeddedArgs, version.deps)).toBe(1);
    expect(version.logs.join('\n')).toMatch(/WHISPER version/);
  });

  it('warns, and lists the engine by version only, when its commit cannot be read', async () => {
    const s = setup();
    const git = s.deps.git;
    s.deps.git = (args, cwd) => (cwd.endsWith('whisper.cpp') ? null : git(args, cwd));
    expect(await run(embeddedArgs, s.deps)).toBe(0);
    expect(s.logs.join('\n')).toMatch(/commit of third_party\/whisper\.cpp is unknown/);
  });

  it('warns about uncommitted changes, and the file says so', async () => {
    const s = setup({ git: { 'status --porcelain': ' M app/src/main.tsx' } });
    expect(await run(embeddedArgs, s.deps)).toBe(0);
    expect(s.logs.join('\n')).toMatch(/uncommitted/);
  });

  it('refuses a command line it cannot read, naming what is missing', async () => {
    const s = setup();
    expect(await run(['embedded', '--repo'], s.deps)).toBe(1);
    expect(await run(['embedded', '--repo', '/r'], s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/missing --/);
  });

  it('refuses a package whose contents are not what the inventory says, and leaves no file beside it (SC-004)', async () => {
    const s = setup();
    await run(embeddedArgs, s.deps);
    s.putApk({ 'lib/arm64-v8a/libsurprise.so': 'x' });
    expect(await run(['final', '--embedded', '/b/sbom.json', '--apk', '/b/app-release.apk', '--out', '/b/app-release.cdx.json'], s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/native libraries.*libsurprise\.so/);
    expect(s.files.has('/b/app-release.cdx.json')).toBe(false);
  });

  it('refuses a package made from an older build: its built-in copy and its web files are not this build\'s', async () => {
    const s = setup();
    await run(embeddedArgs, s.deps);
    s.putApk({ 'assets/public/sbom.json': '{"old":true}\n', 'assets/public/assets/index-OLD.js': 'js' });
    expect(await run(['final', '--embedded', '/b/sbom.json', '--apk', '/b/app-release.apk', '--out', '/b/app-release.cdx.json'], s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/built-in copy/);
    expect(s.logs.join('\n')).toMatch(/web bundle/);
  });

  it('says to run the web build first when the web list is missing its bundle, or is in the old form', async () => {
    const s = setup({ files: { '/b/web.json': JSON.stringify([{ name: 'react', version: '19.3.1' }]) } });
    expect(await run(embeddedArgs, s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/run the web build first/);
  });

  it('asks for the NDK version, which the Android build knows', async () => {
    const s = setup();
    expect(await run(embeddedArgs.filter((a, i, all) => a !== '--ndk' && all[i - 1] !== '--ndk'), s.deps)).toBe(1);
    expect(s.logs.join('\n')).toMatch(/missing --ndk/);
  });

  it('takes the engine\'s commit only when third_party/whisper.cpp is a repository of its own, not the commit of the repository around it', async () => {
    const own = setup();
    const git = own.deps.git;
    own.deps.git = (args, cwd) => (args[0] === 'rev-parse' && args[1] === '--show-toplevel' ? (cwd.endsWith('whisper.cpp') ? cwd : '/r') : git(args, cwd));
    expect(await run(embeddedArgs, own.deps)).toBe(0);
    expect(own.logs.join('\n')).not.toMatch(/commit of third_party\/whisper\.cpp is unknown/);

    const plain = setup();
    const g2 = plain.deps.git;
    plain.deps.git = (args, cwd) => (args[0] === 'rev-parse' && args[1] === '--show-toplevel' ? '/r' : g2(args, cwd)); // a plain folder inside the repository
    expect(await run(embeddedArgs, plain.deps)).toBe(0);
    expect(plain.logs.join('\n')).toMatch(/commit of third_party\/whisper\.cpp is unknown/);
  });

  it('writes the build\'s warnings into the file, so a revision that is unknown is explained there and not only in the build log', async () => {
    const s = setup({ git: { 'rev-parse HEAD': null, 'status --porcelain': null } });
    await run(embeddedArgs, s.deps);
    const props = JSON.parse(s.files.get('/b/sbom.json') as string).metadata.component.properties;
    expect(props).toContainEqual({ name: 'captainslog:notes', value: 'the source revision is unknown (no readable source history)' });
  });
});

