// Builders for synthetic (fictional) archive documents in the shape Google Docs returns. The real
// archive is never a fixture. Indexes are assigned in order, as Docs would.
import type { RawBody, RawElement, RawParagraphElement } from '../../src/archive/read-archive';

export interface RunSpec {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  link?: string;
}
export type Piece = string | RunSpec | RawParagraphElement;

export interface ParaSpec {
  pieces: Piece[];
  style?: string;
  bullet?: { listId: string; level?: number };
}

const runOf = (p: Piece): RawParagraphElement => {
  if (typeof p === 'string') return { textRun: { content: p, textStyle: {} } };
  if ('text' in p) {
    const { text, link, ...flags } = p;
    return { textRun: { content: text, textStyle: { ...flags, ...(link ? { link: { url: link } } : {}) } } };
  }
  return p;
};

export const chipEl = (date: string, locale = 'en'): RawParagraphElement => ({
  dateElement: { dateElementProperties: { timestamp: `${date}T12:00:00Z`, dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale, timeFormat: 'TIME_FORMAT_DISABLED', displayText: `Shown ${date}` } },
});

/** A paragraph from pieces; the closing newline is added. */
export const para = (...pieces: Piece[]): ParaSpec => ({ pieces });
export const styled = (style: string, ...pieces: Piece[]): ParaSpec => ({ pieces, style });
export const bulleted = (listId: string, level: number, ...pieces: Piece[]): ParaSpec => ({ pieces, bullet: { listId, level } });
export const marker = (date: string): ParaSpec => ({ pieces: [chipEl(date)] });
export const blank = (): ParaSpec => ({ pieces: [] });
export const table = (): RawElement => ({ endIndex: 0, table: { rows: 1 } });
export const pageBreakPara = (): ParaSpec => ({ pieces: [{ pageBreak: {} }] });

export function body(items: (ParaSpec | RawElement)[]): RawBody {
  let i = 1;
  const content: RawElement[] = [{ endIndex: 1, sectionBreak: {} }];
  for (const item of items) {
    if (!('pieces' in item)) {
      content.push({ ...item, startIndex: i, endIndex: i + 1 });
      i += 1;
      continue;
    }
    const start = i;
    const elements: RawParagraphElement[] = [];
    for (const piece of item.pieces.map(runOf)) {
      const length = piece.textRun ? piece.textRun.content.length : 1;
      elements.push({ ...piece, startIndex: i, endIndex: i + length });
      i += length;
    }
    elements.push({ textRun: { content: '\n', textStyle: {} }, startIndex: i, endIndex: i + 1 });
    i += 1;
    content.push({
      startIndex: start,
      endIndex: i,
      paragraph: {
        elements,
        paragraphStyle: { namedStyleType: item.style ?? 'NORMAL_TEXT' },
        ...(item.bullet ? { bullet: { listId: item.bullet.listId, nestingLevel: item.bullet.level ?? 0 } } : {}),
      },
    });
  }
  return { content };
}

export const lists = {
  disc: { listProperties: { nestingLevels: [{ glyphSymbol: '●' }, { glyphSymbol: '○' }, { glyphSymbol: '■' }] } },
  numbers: { listProperties: { nestingLevels: [{ glyphType: 'DECIMAL' }, { glyphType: 'ALPHA' }, { glyphType: 'ROMAN' }] } },
};
