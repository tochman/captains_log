import type { Failure } from './bom';
import type { Zip } from './zip';

/** The native libraries the inventory accounts for, by the file names they ship as. */
const ACCOUNTED: [RegExp, string][] = [
  [/^libwhisper.*\.so$/, 'whisper.cpp'],
  [/^libggml.*\.so$/, 'ggml'],
  [/^libc\+\+_shared\.so$/, 'libc++_shared'],
  [/^libomp\.so$/, 'libomp'],
];
const NATIVE_COMPONENTS = ['whisper.cpp', 'ggml', 'libc++_shared', 'libomp'];
const P = 'captainslog:';

/**
 * Checks the inventory against the package it describes (spec 008 SC-004, FR-S12): every native library in the APK
 * is accounted for and every native component listed is in it; the app's built-in copy is the document the file
 * was made from; and the web bundle in the APK is the one the web list was made from, in both directions.
 */
export function verifyApk(apk: Zip, doc: { metadata?: { component?: { properties?: { name: string; value: string }[] } } }, embeddedText: string): Failure[] {
  const fail: Failure[] = [];

  const libs = apk.names.filter((n) => /^lib\/[^/]+\/[^/]+\.so$/.test(n)).map((n) => n.split('/').pop()!);
  const present = new Set<string>();
  const unaccounted: string[] = [];
  for (const lib of libs) {
    const owner = ACCOUNTED.find(([re]) => re.test(lib))?.[1];
    if (owner) present.add(owner);
    else unaccounted.push(lib);
  }
  const listed = new Set(NATIVE_COMPONENTS.filter((n) => (doc as { components?: { name: string }[] }).components?.some((c) => c.name === n)));
  const problems = [
    ...unaccounted.map((l) => `${l} is in the package but not in the inventory`),
    ...[...present].filter((n) => !listed.has(n)).map((n) => `${n} is in the package but not in the inventory`),
    ...[...listed].filter((n) => !present.has(n)).map((n) => `${n} is in the inventory but not in the package`),
  ];
  if (problems.length) fail.push({ check: 'native libraries', detail: problems.join('; ') });

  if (!apk.names.includes('assets/public/sbom.json') || Buffer.from(apk.read('assets/public/sbom.json')).toString('utf8') !== embeddedText) {
    fail.push({ check: 'built-in copy', detail: "the package's assets/public/sbom.json is not the document this file was made from" });
  }

  // Font files are not code but they are software the app ships: the fonts listed and the font files in the package
  // have to agree, in both directions.
  const components = (doc as { components?: { properties?: { name: string; value: string }[] }[] }).components ?? [];
  const fontListed = components.some((c) => c.properties?.some((p) => p.name === `${P}source` && p.value.split(',').includes('font')));
  const fontFiles = apk.names.some((n) => /^assets\/public\/.*\.woff2?$/.test(n));
  if (fontListed !== fontFiles) {
    fail.push({ check: 'fonts', detail: fontFiles ? 'font files are in the package but no font is in the inventory' : 'a font is in the inventory but no font file is in the package' });
  }

  const bundle = doc.metadata?.component?.properties?.find((p) => p.name === `${P}webBundle`)?.value;
  const expected = new Set(bundle ? bundle.split(',') : []);
  const actual = new Set(apk.names.filter((n) => /^assets\/public\/assets\/[^/]+\.js$/.test(n)).map((n) => n.slice('assets/public/'.length)));
  const differs = !bundle || [...expected].some((f) => !actual.has(f)) || [...actual].some((f) => !expected.has(f));
  if (differs) fail.push({ check: 'web bundle', detail: bundle ? 'the web files in the package are not the ones the web list was made from' : 'the document does not say which web bundle it was made from' });
  return fail;
}
