// Reads the bill of materials that the build puts inside the app (spec 008). Nothing here touches the network:
// the file is one of the app's own web assets.

export interface BuildSummary {
  versionName: string;
  versionCode: number;
  /** UTC, as the build recorded it. */
  builtAt: string;
  revision: string;
  /** Null when the build had no source history to ask. */
  treeClean: boolean | null;
  signed: boolean;
  /** What the build said about itself, such as why the revision is unknown. */
  notes: string[];
}
export interface ComponentRow {
  name: string;
  version: string;
  identifier: string;
  licence: string;
  /** Another part the same package is in, such as the web bundle for an Android library. */
  also?: string;
  note?: string;
}
export interface ComponentGroup {
  id: Source;
  title: string;
  rows: ComponentRow[];
}
export interface SoftwareInfo {
  build: BuildSummary;
  groups: ComponentGroup[];
}

type Source = 'android' | 'web' | 'native' | 'font' | 'model';
const GROUPS: { id: Source; title: string }[] = [
  { id: 'android', title: 'Android libraries' },
  { id: 'web', title: 'Web libraries' },
  { id: 'native', title: 'Speech engine' },
  { id: 'font', title: 'Fonts' },
  { id: 'model', title: 'Downloadable speech models' },
];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
const props = (c: Json): Record<string, string> =>
  Object.fromEntries((Array.isArray(c.properties) ? c.properties : []).filter(isObject).map((p) => [String(p.name), String(p.value)]));

/** Every licence the component declares, as the file wrote them; "unknown" when it declares none. */
function licenceOf(c: Json): string {
  const names = (Array.isArray(c.licenses) ? c.licenses : []).filter(isObject).map((l) => {
    const license = isObject(l.license) ? l.license : undefined;
    return str(license?.id) ?? str(license?.name) ?? str(l.expression);
  });
  const found = names.filter((n): n is string => !!n);
  return found.length ? found.join(', ') : 'unknown';
}

const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

/** The build information and the grouped inventory, or null when this is not a bill of materials the app can read. */
export function parseSoftwareInfo(doc: unknown): SoftwareInfo | null {
  if (!isObject(doc) || doc.bomFormat !== 'CycloneDX' || !isObject(doc.metadata)) return null;
  const app = doc.metadata.component;
  if (!isObject(app)) return null;
  const p = props(app);
  const versionName = str(app.version);
  const builtAt = str(doc.metadata.timestamp);
  const revision = p['captainslog:revision'];
  if (!versionName || !builtAt || !revision || !p['captainslog:versionCode']) return null;
  const build: BuildSummary = {
    versionName,
    versionCode: Number(p['captainslog:versionCode']),
    builtAt,
    revision,
    treeClean: p['captainslog:treeClean'] === undefined ? null : p['captainslog:treeClean'] === 'true',
    signed: p['captainslog:signed'] === 'true',
    notes: (p['captainslog:notes'] ?? '').split(' | ').filter(Boolean),
  };

  const groups = GROUPS.map((g) => ({ ...g, rows: [] as ComponentRow[] }));
  for (const c of (Array.isArray(doc.components) ? doc.components : []).filter(isObject)) {
    const cp = props(c);
    const sources = (cp['captainslog:source'] ?? '').split(',') as Source[];
    const group = groups.find((g) => sources.includes(g.id));
    if (!group) continue;
    const purl = str(c.purl) ?? '';
    const joiner = purl.startsWith('pkg:maven') ? ':' : '/';
    const row: ComponentRow = {
      name: c.group ? `${String(c.group)}${joiner}${String(c.name)}` : String(c.name),
      version: str(c.version) ?? 'unknown',
      identifier: purl,
      licence: licenceOf(c),
    };
    const others = sources.filter((s) => s !== group.id);
    if (others.length) row.also = others.join(' and ');
    if (cp['captainslog:installedWithApp'] === 'false') {
      const size = Number(cp['captainslog:sizeBytes']);
      row.note = `${size ? `${mb(size)}, ` : ''}downloaded when you ask for it; not installed with the app`;
    }
    group.rows.push(row);
  }
  return { build, groups: groups.filter((g) => g.rows.length) };
}

/** The built-in copy, or null for a build without one (an older version, or a browser). Never throws. */
export async function readSoftwareInfo(fetchImpl: typeof fetch = fetch): Promise<SoftwareInfo | null> {
  try {
    const res = await fetchImpl('/sbom.json', { cache: 'no-store' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null; // a page served in place of the file is not the file
    return parseSoftwareInfo(await res.json());
  } catch {
    return null;
  }
}
