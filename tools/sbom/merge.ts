import type { Item, Source } from './types';

const ORDER: Source[] = ['android', 'web', 'native', 'font', 'model'];

/**
 * One entry for each identifier, with every part it was found in (the same package can be in the web bundle and in
 * Android), sorted so the same inputs give the same file every time.
 */
export function mergeItems(items: Item[]): Item[] {
  const by = new Map<string, Item>();
  for (const i of items) {
    const have = by.get(i.purl);
    if (!have) {
      by.set(i.purl, { ...i, source: [...i.source] });
      continue;
    }
    have.source = ORDER.filter((s) => have.source.includes(s) || i.source.includes(s));
    have.licenses = [...new Set([...have.licenses, ...i.licenses])];
  }
  return [...by.values()].sort((a, b) => a.purl.localeCompare(b.purl));
}
