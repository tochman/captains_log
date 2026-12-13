import { createHash } from 'node:crypto';
import { CATALOGUE } from '../../app/src/transcribe/catalogue';
import { buildBom, finalizeBom, validateSchema, verifyBom, type Failure } from './bom';
import { readBuildInfo, type BuildInfo } from './build-info';
import { mergeItems } from './merge';
import { androidItems, type NpmInfo } from './sources/android';
import { modelItems } from './sources/models';
import { nativeItems } from './sources/native';
import { webItems, type BundledPackage } from './sources/web';
import { verifyApk } from './apk-check';
import { licensesOf } from './licence';
import { readZip } from './zip';

/** Everything the generator touches outside itself. It has no other way to read the machine (spec 008 FR-S08, R8). */
export interface Deps {
  read: (path: string) => string;
  readBytes: (path: string) => Uint8Array;
  write: (path: string, text: string) => void;
  remove: (path: string) => void;
  git: (args: string[], cwd: string) => string | null;
  now: () => Date;
  log: (message: string) => void;
}

const USAGE = `usage:
  generate build-info --repo <root> --gradle <build.gradle> --signed <true|false> --out <file>
  generate embedded   --repo <root> (--build-info <file> | --gradle <build.gradle> --signed <true|false>) --android-bom <file> --web <file> --ndk <version> --out <file>
  generate final      --embedded <file> --apk <file> --out <file>`;

function options(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key?.startsWith('--') || argv[i + 1] === undefined) throw new Error(USAGE);
    o[key.slice(2)] = argv[i + 1]!;
  }
  return o;
}
const need = (o: Record<string, string>, key: string) => o[key] ?? (() => { throw new Error(`missing --${key}\n${USAGE}`); })();

function buildInfoFrom(o: Record<string, string>, d: Deps): BuildInfo {
  if (o['build-info']) return JSON.parse(d.read(o['build-info']));
  return readBuildInfo({ gradleText: d.read(need(o, 'gradle')), signed: need(o, 'signed') === 'true', now: d.now, git: (args) => d.git(args, need(o, 'repo')) });
}

function engineItems(repo: string, d: Deps, ndkVersion: string) {
  const dir = `${repo}/third_party/whisper.cpp`;
  // The commit is the engine's own only when the folder is a repository of its own (a submodule). A plain folder inside
  // another repository would answer with that repository's commit.
  const own = d.git(['rev-parse', '--show-toplevel'], dir)?.replace(/\/+$/, '').endsWith('whisper.cpp');
  const head = own ? d.git(['rev-parse', 'HEAD'], dir) : null;
  const commit = head && /^[0-9a-f]{40}$/.test(head) ? head : null;
  if (!commit) d.log('warning: the commit of third_party/whisper.cpp is unknown; the engine is listed by version only');
  const version = (text: string, prefix: string) => {
    const part = (n: string) => new RegExp(`set\\(${prefix}_VERSION_${n}\\s+(\\d+)\\)`).exec(text)?.[1];
    const [a, b, c] = ['MAJOR', 'MINOR', 'PATCH'].map(part);
    if (a === undefined || b === undefined || c === undefined) throw new Error(`cannot read the ${prefix} version`);
    return `${a}.${b}.${c}`;
  };
  const licenseText = d.read(`${dir}/LICENSE`);
  if (!/^MIT License/.test(licenseText)) throw new Error('third_party/whisper.cpp/LICENSE is not the MIT licence this file declares');
  return nativeItems({ whisperVersion: version(d.read(`${dir}/CMakeLists.txt`), 'WHISPER'), whisperCommit: commit, ggmlVersion: version(d.read(`${dir}/ggml/CMakeLists.txt`), 'GGML'), license: 'MIT', ndkVersion });
}

async function embedded(o: Record<string, string>, d: Deps): Promise<number> {
  const repo = need(o, 'repo');
  const info = buildInfoFrom(o, d);
  const npm = (name: string): NpmInfo | null => {
    // Packages that only the app needs are installed under app/node_modules; the shared ones are hoisted to the root.
    for (const base of [`${repo}/app/node_modules`, `${repo}/node_modules`]) {
      try {
        const p = JSON.parse(d.read(`${base}/${name}/package.json`));
        return { name, version: p.version, licenses: licensesOf(p) };
      } catch {
        // Not here: try the next place.
      }
    }
    return null;
  };
  const web = JSON.parse(d.read(need(o, 'web'))) as { bundle?: string[]; packages?: BundledPackage[] };
  if (!web.bundle?.length || !web.packages) throw new Error('the web list is not in the expected form: run the web build first (`npm run android -w app`)');
  const items = mergeItems([...androidItems(JSON.parse(d.read(need(o, 'android-bom'))), npm), ...webItems(web.packages), ...engineItems(repo, d, need(o, 'ndk')), ...modelItems(CATALOGUE)]);
  const { json, unknownLicences } = buildBom(info, items, web.bundle);
  const failures: Failure[] = [...(await validateSchema(json)).map((detail) => ({ check: 'schema', detail })), ...verifyBom(json, { info, mode: 'embedded', modelCount: CATALOGUE.length })];
  return finish(failures, d, () => {
    d.write(need(o, 'out'), json);
    for (const w of info.warnings) d.log(`warning: ${w}`);
    if (info.treeClean === false) d.log('warning: the source tree has uncommitted changes; the file says so');
    if (unknownLicences) d.log(`warning: ${unknownLicences} component(s) with no licence in their own metadata, listed as unknown`);
    d.log(`software bill of materials: ${items.length} components, version ${info.versionName} (${info.versionCode}), revision ${info.revision}`);
  });
}

async function final(o: Record<string, string>, d: Deps): Promise<number> {
  const out = need(o, 'out');
  d.remove(out); // an old file must never be taken for this build's
  const embeddedJson = d.read(need(o, 'embedded'));
  const doc = JSON.parse(embeddedJson);
  const props = Object.fromEntries((doc.metadata?.component?.properties ?? []).map((p: { name: string; value: string }) => [p.name, p.value]));
  const info: BuildInfo = {
    versionName: doc.metadata.component.version,
    versionCode: Number(props['captainslog:versionCode']),
    builtAt: doc.metadata.timestamp,
    revision: props['captainslog:revision'],
    treeClean: props['captainslog:treeClean'] === undefined ? null : props['captainslog:treeClean'] === 'true',
    signed: props['captainslog:signed'] === 'true',
    warnings: [],
  };
  const apkBytes = d.readBytes(need(o, 'apk'));
  const sha = createHash('sha256').update(apkBytes).digest('hex');
  const json = finalizeBom(embeddedJson, sha);
  const failures: Failure[] = [
    ...(await validateSchema(embeddedJson)).map((detail) => ({ check: 'schema (embedded)', detail })),
    ...(await validateSchema(json)).map((detail) => ({ check: 'schema', detail })),
    ...verifyBom(json, { info, mode: 'final', apkSha256: sha, modelCount: CATALOGUE.length }),
    ...verifyApk(readZip(apkBytes), doc, embeddedJson),
  ];
  return finish(failures, d, () => {
    d.write(out, json);
    d.log(`software bill of materials written, APK SHA-256 ${sha}`);
  });
}

function finish(failures: Failure[], d: Deps, write: () => void): number {
  if (failures.length) {
    for (const f of failures) d.log(`error: software bill of materials check failed: ${f.check}: ${f.detail}`);
    return 1;
  }
  write();
  return 0;
}

/** Returns the exit code. Any failure is reported by name and nothing that looks valid is left behind. */
export async function run(argv: string[], d: Deps): Promise<number> {
  try {
    const [command, ...rest] = argv;
    const o = options(rest);
    if (command === 'build-info') {
      const info = readBuildInfo({ gradleText: d.read(need(o, 'gradle')), signed: need(o, 'signed') === 'true', now: d.now, git: (args) => d.git(args, need(o, 'repo')) });
      d.write(need(o, 'out'), `${JSON.stringify(info, null, 2)}\n`);
      return 0;
    }
    if (command === 'embedded') return await embedded(o, d);
    if (command === 'final') return await final(o, d);
    d.log(USAGE);
    return 1;
  } catch (e) {
    d.log(`error: software bill of materials: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
