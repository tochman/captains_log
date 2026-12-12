import { ProviderError } from '../errors';
import { paragraphs, type DocsBody, type Paragraph } from './docs-model';
import { markerFor } from './date-markers';

export interface Marker {
  /** YYYY-MM-DD; empty when `ambiguous`. */
  date: string;
  ambiguous?: true;
  startIndex: number;
  endIndex: number;
  /** Position in `paragraphs`. */
  position: number;
}

export interface Structure {
  paragraphs: Paragraph[];
  introduction: Paragraph[];
  /** In document order (newest first by convention). */
  markers: Marker[];
  /**
   * Where something can be appended at the very end of the document. When the final paragraph is a
   * blank terminator this is its start (insert whole paragraphs there). When the final paragraph has
   * text, it is the end of that text, before its closing newline (`endsWithText`): Docs does not
   * allow an insert after the last newline, so the planner must end that paragraph first.
   */
  endIndex: number;
  /** The document's final paragraph has text (or a date chip) instead of being a blank terminator. */
  endsWithText: boolean;
}

export function parseStructure(body: DocsBody): Structure {
  const ps = paragraphs(body);
  const markers: Marker[] = [];
  ps.forEach((p, position) => {
    const m = markerFor(p);
    if (m) markers.push({ date: 'date' in m ? m.date : '', ...('ambiguous' in m ? { ambiguous: true as const } : {}), startIndex: p.startIndex, endIndex: p.endIndex, position });
  });
  const last = body.content.at(-1)!;
  // `paragraphs()` drops a blank terminator, so a last paragraph that is still listed has content.
  const endsWithText = ps.length > 0 && ps.at(-1)!.endIndex === last.endIndex;
  return {
    paragraphs: ps,
    introduction: ps.slice(0, markers[0]?.position ?? ps.length),
    markers,
    endIndex: endsWithText ? last.endIndex - 1 : (last.startIndex ?? 1),
    endsWithText,
  };
}

/**
 * Scoped ambiguity check (research.md §R5): only the newest marker and markers for the save
 * date matter. Hand-kept disorder further down is normal and ignored. Throws STRUCTURE_AMBIGUOUS
 * rather than guess where to write (FR-026).
 */
export function assertSafeToInsert(s: Structure, saveDate: string) {
  const top = s.markers[0];
  if (!top) return;
  const today = s.markers.filter((m) => m.date === saveDate);
  // The newest marker is the one with the latest date, wherever it sits: the first marker is not
  // always it (a hand-edited document), and a newer day further down still decides where today goes.
  const dated = s.markers.filter((m) => !m.ambiguous);
  const newest = dated.reduce((latest, m) => (m.date > latest ? m.date : latest), '');
  const unsafe =
    top.ambiguous ||
    newest > saveDate ||
    dated.filter((m) => m.date === newest).length > 1 ||
    today.length > 1 ||
    (today.length === 1 && today[0] !== top);
  if (unsafe) throw new ProviderError('STRUCTURE_AMBIGUOUS');
}
