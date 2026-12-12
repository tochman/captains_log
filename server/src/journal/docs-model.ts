// Subset of the Google Docs v1 body shape (documents.get), and a block view of it.
// Observed real-journal shape: research.md §R5.

export interface Chip {
  dateFormat: string;
  locale: string;
}

export type Block =
  | { kind: 'date'; date: string; chip: Chip }
  | { kind: 'text'; text: string }
  | { kind: 'blank' };

export interface ParagraphElement {
  startIndex: number;
  endIndex: number;
  textRun?: { content: string };
  dateElement?: {
    dateElementProperties: { timestamp: string; dateFormat?: string; locale?: string; displayText?: string };
  };
}

export interface StructuralElement {
  startIndex?: number;
  endIndex: number;
  sectionBreak?: Record<string, unknown>;
  paragraph?: { elements: ParagraphElement[]; paragraphStyle?: { namedStyleType?: string } };
}

export interface DocsBody {
  content: StructuralElement[];
}

export interface Paragraph {
  startIndex: number;
  endIndex: number;
  block: Block;
  /** The chip date if the paragraph contains one, even when it also contains text. */
  chipDate?: string;
}

const displayText = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );

function elementsFor(b: Block): Omit<ParagraphElement, 'startIndex' | 'endIndex'>[] {
  if (b.kind === 'date') {
    return [
      {
        dateElement: {
          dateElementProperties: {
            timestamp: `${b.date}T12:00:00Z`,
            dateFormat: b.chip.dateFormat,
            locale: b.chip.locale,
            displayText: displayText(b.date),
          },
        },
      },
      { textRun: { content: '\n' } },
    ];
  }
  return [{ textRun: { content: b.kind === 'text' ? `${b.text}\n` : '\n' } }];
}

const length = (e: Omit<ParagraphElement, 'startIndex' | 'endIndex'>) => (e.dateElement ? 1 : e.textRun!.content.length);

/** Paragraph objects for blocks (indexes assigned by reindex). */
export function paragraphsFor(blocks: Block[]): StructuralElement[] {
  return blocks.map((b) => ({
    endIndex: 0,
    paragraph: {
      elements: elementsFor(b).map((e) => ({ ...e, startIndex: 0, endIndex: 0 })),
      paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
    },
  }));
}

/** Recompute all indexes, as Docs does after an edit. Body starts at 1 after the section break. */
export function reindex(content: StructuralElement[]): StructuralElement[] {
  let i = 1;
  return content.map((el) => {
    if (!el.paragraph) return { ...el, startIndex: undefined, endIndex: 1 };
    const start = i;
    const elements = el.paragraph.elements.map((e) => {
      const s = i;
      i += length(e);
      return { ...e, startIndex: s, endIndex: i };
    });
    return { ...el, startIndex: start, endIndex: i, paragraph: { ...el.paragraph, elements } };
  });
}

/** A document body as Docs would return it, including the final paragraph every doc has. */
export function bodyFromBlocks(blocks: Block[]): DocsBody {
  return { content: reindex([{ endIndex: 1, sectionBreak: {} }, ...paragraphsFor([...blocks, { kind: 'blank' }])]) };
}

/** One paragraph element as a block: a date, text, or blank. null for anything that is not a paragraph. */
export function paragraphOf(el: StructuralElement): Paragraph | null {
  if (!el.paragraph) return null;
  const text = el.paragraph.elements.map((e) => e.textRun?.content ?? '').join('').replace(/\n$/, '');
  const chip = el.paragraph.elements.find((e) => e.dateElement)?.dateElement?.dateElementProperties;
  const chipDate = chip?.timestamp.slice(0, 10);
  let block: Block;
  if (chip && text.trim() === '') {
    block = { kind: 'date', date: chipDate!, chip: { dateFormat: chip.dateFormat ?? '', locale: chip.locale ?? '' } };
  } else if (text.trim() === '' && !chip) {
    block = { kind: 'blank' };
  } else {
    block = { kind: 'text', text };
  }
  return { startIndex: el.startIndex!, endIndex: el.endIndex, block, ...(chipDate ? { chipDate } : {}) };
}

export function paragraphs(body: DocsBody): Paragraph[] {
  const out: Paragraph[] = [];
  for (const el of body.content) {
    const p = paragraphOf(el);
    if (p) out.push(p);
  }
  // The last paragraph is the document's mandatory terminator, not content.
  const last = out.at(-1);
  if (last?.block.kind === 'blank') out.pop();
  return out;
}

export const blocksFromBody = (body: DocsBody): Block[] => paragraphs(body).map((p) => p.block);
