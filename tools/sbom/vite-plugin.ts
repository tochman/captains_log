import type { BundledPackage } from './sources/web';

type PackageJson = { name: string; version: string; license?: string | { type?: string } };

/**
 * The npm packages that are in the bundle, from the module ids the bundler reports (R2). A package that is only
 * used to build or test the app is never in the module graph, so it is never listed.
 */
export function packagesFromModules(ids: string[], readJson: (packageDir: string) => PackageJson | null): BundledPackage[] {
  const dirs = new Set<string>();
  for (const id of ids) {
    if (id.startsWith('\0')) continue;
    const at = id.lastIndexOf('/node_modules/');
    if (at < 0) continue;
    const rest = id.slice(at + '/node_modules/'.length).split('/');
    const name = rest[0]!.startsWith('@') ? rest.slice(0, 2).join('/') : rest[0]!;
    dirs.add(`${id.slice(0, at)}/node_modules/${name}`);
  }
  const out: BundledPackage[] = [];
  for (const dir of dirs) {
    const p = readJson(dir);
    if (!p) throw new Error(`a package in the bundle has no readable package.json: ${dir.split('/node_modules/').pop()}`);
    out.push({ name: p.name, version: p.version, license: typeof p.license === 'string' ? p.license : p.license?.type });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** A Vite plugin that writes the bundled packages next to the build, for the generator to read. */
export function sbomWebPlugin(o: { out: string; readJson: (packageDir: string) => PackageJson | null; write: (path: string, text: string) => void }) {
  return {
    name: 'captains-log-sbom-web',
    generateBundle(_options: unknown, bundle: Record<string, { type: string; modules?: Record<string, unknown> }>) {
      const ids = Object.values(bundle).flatMap((c) => (c.type === 'chunk' ? Object.keys(c.modules ?? {}) : []));
      // The files the packages came from, so the build can check that the package holds exactly this bundle.
      const files = Object.entries(bundle).filter(([name, c]) => c.type === 'chunk' && name.endsWith('.js')).map(([name]) => name).sort();
      o.write(o.out, `${JSON.stringify({ bundle: files, packages: packagesFromModules(ids, o.readJson) }, null, 2)}\n`);
    },
  };
}
