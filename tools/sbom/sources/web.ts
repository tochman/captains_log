import { npmPurl, splitName } from '../purl';
import type { Item } from '../types';

export interface BundledPackage {
  name: string;
  version: string;
  license?: string;
}

/** The npm packages that are in the web bundle, as the web build listed them (R2); font packages are filed as fonts. */
export const webItems = (packages: BundledPackage[]): Item[] =>
  packages.map((p) => ({
    ...splitName(p.name),
    version: p.version,
    purl: npmPurl(p.name, p.version),
    licenses: p.license ? [p.license] : [],
    source: [p.name.startsWith('@fontsource/') ? 'font' : 'web'],
  }));
