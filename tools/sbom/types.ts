export type Source = 'android' | 'web' | 'native' | 'font' | 'model';

/** One component of the inventory, before it is written as CycloneDX. */
export interface Item {
  name: string;
  group?: string;
  version: string;
  purl: string;
  /** SPDX ids or licence names. Empty means the component's own metadata does not say, and the file writes "unknown". */
  licenses: string[];
  source: Source[];
  type?: 'library' | 'machine-learning-model';
  /** Not installed with the app (the speech models). */
  optional?: boolean;
  hashes?: { sha256: string };
  bytes?: number;
  url?: string;
  /** The source commit it was built from, when known (the vendored engine). */
  commit?: string;
  /** Where its source lives. */
  repository?: string;
}
