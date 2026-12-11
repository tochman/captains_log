import type { UncertainSpan } from './ports';

/**
 * Real composers mark passages they could not make out as `[?…]` (COMPOSITION_INSTRUCTIONS).
 * The markers are removed and the kept wording is reported as uncertain spans for review.
 * An unclosed marker is left as it is: we never guess where an uncertain passage ends.
 */
export function parseUncertainMarkers(raw: string): { text: string; uncertainSpans: UncertainSpan[] } {
  const source = raw.trim();
  const uncertainSpans: UncertainSpan[] = [];
  let text = '';
  let last = 0;
  for (const m of source.matchAll(/\[\?([^\]]*)\]/g)) {
    text += source.slice(last, m.index);
    const kept = m[1]!;
    if (kept) uncertainSpans.push({ start: text.length, end: text.length + kept.length });
    text += kept;
    last = m.index! + m[0].length;
  }
  text += source.slice(last);
  return { text, uncertainSpans };
}
