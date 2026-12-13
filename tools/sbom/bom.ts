import { createHash } from 'node:crypto';
import { Enums, Models, Serialize, Spec, SPDX, Validation } from '@cyclonedx/cyclonedx-library';
import type { BuildInfo } from './build-info';
import type { Item } from './types';

const APP_ID = 'org.captainslog.app';
const SHA256 = /^[0-9a-f]{64}$/;
const P = 'captainslog:';

function licenseOf(name: string) {
  if (/\s(?:WITH|OR|AND)\s/.test(name)) return new Models.LicenseExpression(name);
  if (SPDX.isSupportedSpdxId(name)) return new Models.SpdxLicense(name);
  return new Models.NamedLicense(name);
}

function componentOf(i: Item): Models.Component {
  const c = new Models.Component(i.type === 'machine-learning-model' ? Enums.ComponentType.MachineLearningModel : Enums.ComponentType.Library, i.name, {
    group: i.group,
    version: i.version,
    bomRef: i.purl,
    purl: i.purl,
    scope: i.optional ? Enums.ComponentScope.Optional : Enums.ComponentScope.Required,
  });
  for (const l of i.licenses.length ? i.licenses : ['unknown']) c.licenses.add(licenseOf(l));
  if (i.hashes) c.hashes.set(Enums.HashAlgorithm['SHA-256'], i.hashes.sha256);
  c.properties.add(new Models.Property(`${P}source`, i.source.join(',')));
  if (i.optional) c.properties.add(new Models.Property(`${P}installedWithApp`, 'false'));
  if (i.bytes !== undefined) c.properties.add(new Models.Property(`${P}sizeBytes`, String(i.bytes)));
  if (i.url) c.externalReferences.add(new Models.ExternalReference(i.url, Enums.ExternalReferenceType.Distribution));
  if (i.repository) c.externalReferences.add(new Models.ExternalReference(i.repository, Enums.ExternalReferenceType.VCS));
  if (i.commit) c.properties.add(new Models.Property(`${P}commit`, i.commit));
  return c;
}

/** A serial number that depends only on the build's identity, so the same build always gives the same file. */
const serialOf = (info: BuildInfo) => {
  const h = createHash('sha256').update(`${info.revision}|${info.versionCode}|${info.builtAt}`).digest('hex');
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/**
 * The document that goes inside the app: the build's identity and the inventory. It cannot hold the checksum of
 * the package that contains it, so that is added beside the APK by finalizeBom (R5).
 */
export function buildBom(info: BuildInfo, items: Item[], webBundle: string[] = []): { json: string; unknownLicences: number } {
  const bom = new Models.Bom({ serialNumber: serialOf(info) });
  const app = new Models.Component(Enums.ComponentType.Application, "Captain's Log", {
    version: info.versionName,
    bomRef: APP_ID,
    purl: `pkg:generic/${APP_ID}@${info.versionName}?versionCode=${info.versionCode}`,
  });
  app.properties.add(new Models.Property(`${P}versionCode`, String(info.versionCode)));
  app.properties.add(new Models.Property(`${P}revision`, info.revision));
  if (info.treeClean !== null) app.properties.add(new Models.Property(`${P}treeClean`, String(info.treeClean)));
  app.properties.add(new Models.Property(`${P}signed`, String(info.signed)));
  // What the build had to say about itself (an unknown revision, for one), so the file explains it and not only the log.
  if (info.warnings.length) app.properties.add(new Models.Property(`${P}notes`, info.warnings.join(' | ')));
  // Which web files the web list was made from, so the build can check the package holds exactly those.
  if (webBundle.length) app.properties.add(new Models.Property(`${P}webBundle`, [...webBundle].sort().join(',')));
  bom.metadata.component = app;
  bom.metadata.timestamp = new Date(info.builtAt);
  for (const i of items) bom.components.add(componentOf(i));

  const serializer = new Serialize.JsonSerializer(new Serialize.JSON.Normalize.Factory(Spec.Spec1dot6));
  const doc = JSON.parse(serializer.serialize(bom, { sortLists: true }));
  doc.metadata.timestamp = info.builtAt; // to the second, as it was taken
  return { json: `${JSON.stringify(doc, null, 2)}\n`, unknownLicences: items.filter((i) => !i.licenses.length).length };
}

/** The document beside the APK: the embedded one plus the APK's own SHA-256, and nothing else. */
export function finalizeBom(embeddedJson: string, apkSha256: string): string {
  if (!SHA256.test(apkSha256)) throw new Error('not a SHA-256 checksum');
  const doc = JSON.parse(embeddedJson);
  doc.metadata.component.hashes = [{ alg: 'SHA-256', content: apkSha256 }];
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** Strict validation against the CycloneDX 1.6 JSON schema: unknown fields fail too (R7). */
export async function validateSchema(json: string): Promise<string[]> {
  try {
    JSON.parse(json);
  } catch {
    return ['not valid JSON'];
  }
  const error = await new Validation.JsonStrictValidator(Spec.Version.v1dot6).validate(json);
  if (!error) return [];
  const where = (error as { details?: unknown }).details;
  return [`does not match the CycloneDX 1.6 schema${where ? `: ${JSON.stringify(where).slice(0, 300)}` : ''}`];
}

export interface Failure {
  check: string;
  detail: string;
}

/** Packages that only build or test the app; none of them may be listed as included (spec FR-S04). */
const TOOLING = /^(vite|vitest|typescript|eslint|prettier|tsx|jsdom|@types\/.+|@capacitor\/cli|@vitejs\/.+|@testing-library\/.+|vitest-axe)$/;

/** The spec's own required items, beyond the schema: a schema-valid file can still be incomplete. */
export function verifyBom(json: string, o: { info: BuildInfo; mode: 'embedded' | 'final'; apkSha256?: string; modelCount: number }): Failure[] {
  let doc;
  try {
    doc = JSON.parse(json);
  } catch {
    return [{ check: 'readable JSON', detail: 'the text is not JSON' }];
  }
  const fail: Failure[] = [];
  const need = (ok: boolean, check: string, detail: string) => ok || fail.push({ check, detail });
  const app = doc.metadata?.component ?? {};
  const prop = (c: { properties?: { name: string; value: string }[] }, name: string) => c.properties?.find((p) => p.name === `${P}${name}`)?.value;
  const comps: { name: string; group?: string; type: string; properties?: { name: string; value: string }[] }[] = doc.components ?? [];
  const from = (s: string) => comps.filter((c) => (prop(c, 'source') ?? '').split(',').includes(s));
  const full = (c: { name: string; group?: string }) => (c.group ? `${c.group}/${c.name}` : c.name);

  need(app.version === o.info.versionName, 'version name', `the file says ${app.version}, build.gradle says ${o.info.versionName}`);
  need(prop(app, 'versionCode') === String(o.info.versionCode), 'version code', `the file says ${prop(app, 'versionCode')}, build.gradle says ${o.info.versionCode}`);
  need(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(doc.metadata?.timestamp ?? ''), 'build time (UTC)', `got ${doc.metadata?.timestamp}`);
  const rev = prop(app, 'revision') ?? '';
  need(rev === 'unknown' || /^[0-9a-f]{40}$/.test(rev), 'source revision', `got ${rev}`);
  need(comps.length > 0, 'components', 'the component list is empty');
  need(from('android').length > 0, 'Android libraries', 'none listed');
  need(from('web').length > 0, 'web libraries', 'none listed');
  need(['whisper.cpp', 'ggml', 'libc++_shared', 'libomp'].every((n) => from('native').some((c) => c.name === n)), 'speech engine', 'whisper.cpp, ggml and the two runtimes they need must all be listed');
  need(comps.filter((c) => c.type === 'machine-learning-model').length === o.modelCount, 'downloadable models', `expected ${o.modelCount}`);
  const tools = comps.filter((c) => TOOLING.test(full(c)) && c.type !== 'machine-learning-model').map(full);
  need(!tools.length, 'build or test tools', `listed as included: ${tools.join(', ')}`);

  const hash = (app.hashes ?? []).find((h: { alg: string }) => h.alg === 'SHA-256')?.content;
  if (o.mode === 'final') need(!!o.apkSha256 && hash === o.apkSha256, 'APK checksum', 'the file does not carry the checksum of this APK');
  else need(hash === undefined, 'no package checksum inside the app', 'a package cannot know its own checksum');
  return fail;
}
