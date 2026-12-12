import { paragraphOf, type StructuralElement } from '../journal/docs-model';
import { markerFor } from '../journal/date-markers';

// The parts of a Google Docs document the archive reader looks at (documents.get).
export interface RawTextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  link?: { url?: string };
}
export interface RawParagraphElement {
  startIndex?: number;
  endIndex?: number;
  textRun?: { content: string; textStyle?: RawTextStyle };
  dateElement?: { dateElementProperties: { timestamp: string; dateFormat?: string; locale?: string; timeFormat?: string; displayText?: string } };
  inlineObjectElement?: unknown;
  pageBreak?: unknown;
  columnBreak?: unknown;
  footnoteReference?: unknown;
  horizontalRule?: unknown;
  equation?: unknown;
  person?: unknown;
  richLink?: unknown;
  autoText?: unknown;
}
export interface RawElement {
  startIndex?: number;
  endIndex: number;
  sectionBreak?: Record<string, unknown>;
  table?: unknown;
  tableOfContents?: unknown;
  paragraph?: {
    elements: RawParagraphElement[];
    paragraphStyle?: { namedStyleType?: string };
    bullet?: { listId: string; nestingLevel?: number };
    positionedObjectIds?: string[];
  };
}
export interface RawBody {
  content: RawElement[];
}
export type RawLists = Record<string, { listProperties?: { nestingLevels?: { glyphType?: string; glyphSymbol?: string }[] } }>;

// What is copied.
export interface Run {
  text: string;
  bold?: true;
  italic?: true;
  underline?: true;
  strikethrough?: true;
  link?: string;
}
export type ParagraphStyle = 'NORMAL_TEXT' | 'HEADING_1' | 'HEADING_2' | 'HEADING_3' | 'HEADING_4' | 'HEADING_5' | 'HEADING_6' | 'TITLE' | 'SUBTITLE';
export interface RichParagraph {
  runs: Run[];
  style: ParagraphStyle;
  bullet?: { level: number; ordered: boolean };
}
export interface Section {
  date: string;
  /** 1-based position among all the markers in the archive. */
  markerOrdinal: number;
  paragraphs: RichParagraph[];
}
export const UNSUPPORTED_KINDS = ['table', 'tableOfContents', 'image', 'pageBreak', 'columnBreak', 'footnote', 'equation', 'horizontalRule', 'richLink', 'person', 'autoText', 'positionedObject'] as const;
export type UnsupportedKind = (typeof UNSUPPORTED_KINDS)[number];

export interface ArchiveRead {
  /** Paragraphs before the first marker: not copied. */
  introduction: number;
  sections: Section[];
  /** Elements inside the days that the copy cannot carry, by kind. Only counts are kept. */
  unsupported: Partial<Record<UnsupportedKind, number>>;
  /** Date chips in the middle of a paragraph, turned into their displayed text. */
  inlineDateChips: number;
  /** Markers that cannot be read to one date, by their order among the markers. */
  ambiguous: number[];
}

const STYLES = new Set<string>(['NORMAL_TEXT', 'HEADING_1', 'HEADING_2', 'HEADING_3', 'HEADING_4', 'HEADING_5', 'HEADING_6', 'TITLE', 'SUBTITLE']);
const ORDERED_GLYPHS = new Set(['DECIMAL', 'ZERO_DECIMAL', 'ALPHA', 'UPPER_ALPHA', 'ROMAN', 'UPPER_ROMAN']);

const INLINE_UNSUPPORTED: [keyof RawParagraphElement, UnsupportedKind][] = [
  ['inlineObjectElement', 'image'],
  ['pageBreak', 'pageBreak'],
  ['columnBreak', 'columnBreak'],
  ['footnoteReference', 'footnote'],
  ['horizontalRule', 'horizontalRule'],
  ['equation', 'equation'],
  ['person', 'person'],
  ['richLink', 'richLink'],
  ['autoText', 'autoText'],
];

/**
 * Read an archive document into its days. Only structure and the text to copy are kept; what
 * cannot be copied is counted by kind and never retained (FR-A03, FR-A06, FR-A07, FR-A08).
 */
export function readArchive(body: RawBody, lists: RawLists = {}): ArchiveRead {
  const out: ArchiveRead = { introduction: 0, sections: [], unsupported: {}, inlineDateChips: 0, ambiguous: [] };
  const count = (kind: UnsupportedKind) => (out.unsupported[kind] = (out.unsupported[kind] ?? 0) + 1);
  let markers = 0;
  let current: Section | null = null;

  for (const el of body.content) {
    if (el.sectionBreak !== undefined) continue;
    if (!el.paragraph) {
      if (!current) continue;
      if (el.table !== undefined) count('table');
      else if (el.tableOfContents !== undefined) count('tableOfContents');
      continue;
    }
    const mark = markerFor(paragraphOf(el as StructuralElement)!);
    if (mark && 'date' in mark) {
      markers++;
      current = { date: mark.date, markerOrdinal: markers, paragraphs: [] };
      out.sections.push(current);
      continue;
    }
    if (mark && 'ambiguous' in mark) {
      markers++;
      out.ambiguous.push(markers);
    }
    if (!current) {
      out.introduction++;
      continue;
    }
    current.paragraphs.push(richParagraph(el.paragraph, lists, count, () => out.inlineDateChips++));
  }
  return out;
}

function richParagraph(p: NonNullable<RawElement['paragraph']>, lists: RawLists, count: (k: UnsupportedKind) => void, chip: () => void): RichParagraph {
  const runs: Run[] = [];
  for (const e of p.elements) {
    if (e.textRun) {
      const s = e.textRun.textStyle ?? {};
      const run: Run = { text: e.textRun.content };
      if (s.bold) run.bold = true;
      if (s.italic) run.italic = true;
      if (s.underline) run.underline = true;
      if (s.strikethrough) run.strikethrough = true;
      if (s.link?.url) run.link = s.link.url;
      runs.push(run);
    } else if (e.dateElement) {
      chip();
      runs.push({ text: e.dateElement.dateElementProperties.displayText ?? e.dateElement.dateElementProperties.timestamp.slice(0, 10) });
    } else {
      for (const [key, kind] of INLINE_UNSUPPORTED) if (e[key] !== undefined) count(kind);
    }
  }
  if (p.positionedObjectIds?.length) count('positionedObject');
  // The closing newline belongs to the paragraph, not to its text.
  const last = runs.at(-1);
  if (last) last.text = last.text.replace(/\n$/, '');
  const text = runs.filter((r) => r.text !== '');
  const named = p.paragraphStyle?.namedStyleType ?? 'NORMAL_TEXT';
  const result: RichParagraph = { runs: text, style: (STYLES.has(named) ? named : 'NORMAL_TEXT') as ParagraphStyle };
  if (p.bullet) {
    const level = p.bullet.nestingLevel ?? 0;
    const glyph = lists[p.bullet.listId]?.listProperties?.nestingLevels?.[level]?.glyphType;
    result.bullet = { level, ordered: glyph !== undefined && ORDERED_GLYPHS.has(glyph) };
  }
  return result;
}
