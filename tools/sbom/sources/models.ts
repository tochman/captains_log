import type { Item } from '../types';

interface CatalogueEntry {
  url: string;
  bytes: number;
  sha256: string;
  license: string;
}

/**
 * The speech models the app can download after installation (R4), from the same catalogue the app checks
 * downloads against. They are not part of the package, so they are optional and say so.
 */
export function modelItems(catalogue: CatalogueEntry[]): Item[] {
  return catalogue.map((m) => {
    const path = new URL(m.url).pathname.split('/').filter(Boolean); // owner, repository, resolve, main, file
    const [group, repository] = [path[0]!, path[1]!];
    const file = path[path.length - 1]!;
    const version = m.sha256.slice(0, 12); // the file's identity; the full SHA-256 is in the hashes
    return {
      group,
      name: `${repository}/${file}`,
      version,
      purl: `pkg:generic/${group}/${repository}@${version}`,
      licenses: [m.license],
      source: ['model'] as const,
      type: 'machine-learning-model' as const,
      optional: true,
      hashes: { sha256: m.sha256 },
      bytes: m.bytes,
      url: m.url,
    };
  });
}
