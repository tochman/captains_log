// A small in-memory Google Docs that applies batchUpdate requests, to prove request builders correct.
// It supports only what the archive import sends, and it throws on anything out of range, so index
// mistakes show up as failures rather than as quietly wrong documents.
type Style = { bold?: true; italic?: true; underline?: true; strikethrough?: true; link?: string };
type Cell = { ch: string } | { chip: string };
interface Slot { cell: Cell; style: Style }

export interface SimParagraph {
  runs: { text: string; bold?: true; italic?: true; underline?: true; strikethrough?: true; link?: string }[];
  style: string;
  bullet?: { level: number; ordered: boolean };
  /** The date, when the paragraph is a date chip alone. */
  chip?: string;
}

export function createSimDoc() {
  const slots: Slot[] = [{ cell: { ch: '\n' }, style: {} }]; // a new document: one empty paragraph
  const paraStyle = new Map<number, string>(); // by paragraph ordinal
  const bullets = new Map<number, { preset: string }>();
  let requests = 0;

  const at = (index: number, allowEnd = false) => {
    if (index < 1 || index > slots.length + (allowEnd ? 1 : 0)) throw new Error(`index ${index} is outside the document (1..${slots.length})`);
    return index - 1;
  };
  const paragraphRanges = () => {
    const out: [number, number][] = [];
    let start = 0;
    slots.forEach((s, i) => {
      if ('ch' in s.cell && s.cell.ch === '\n') {
        out.push([start, i]);
        start = i + 1;
      }
    });
    return out;
  };
  const touching = (startIndex: number, endIndex: number) => {
    const a = at(startIndex);
    const b = endIndex - 1;
    if (endIndex <= startIndex || b > slots.length) throw new Error(`range ${startIndex}-${endIndex} is invalid`);
    return paragraphRanges().map((r, i) => ({ r, i })).filter(({ r }) => r[1] >= a && r[0] < b);
  };
  // Paragraph ordinals shift as paragraphs are inserted; keep the maps keyed by position at the time they are set.
  const shiftOrdinals = (fromOrdinal: number, by: number) => {
    for (const m of [paraStyle, bullets] as Map<number, never>[]) {
      const entries = [...m.entries()].sort((x, y) => y[0] - x[0]);
      for (const [k, v] of entries) {
        if (k >= fromOrdinal) {
          m.delete(k);
          m.set(k + by, v);
        }
      }
    }
  };

  return {
    apply(reqs: object[]) {
      for (const r of reqs as Record<string, unknown>[]) {
        requests++;
        if (r.insertText) {
          const { location, text } = r.insertText as { location: { index: number }; text: string };
          const i = at(location.index, true);
          const before = paragraphRanges().filter(([, end]) => end < i).length;
          const newlines = [...text].filter((c) => c === '\n').length;
          slots.splice(i, 0, ...text.split('').map((ch) => ({ cell: { ch }, style: {} as Style }))); // UTF-16 units, as Docs counts them
          if (newlines) shiftOrdinals(before + 1, newlines);
        } else if (r.insertDate) {
          const { location, dateElementProperties } = r.insertDate as { location: { index: number }; dateElementProperties: { timestamp: string } };
          slots.splice(at(location.index, true), 0, { cell: { chip: dateElementProperties.timestamp.slice(0, 10) }, style: {} });
        } else if (r.updateTextStyle) {
          const { range, textStyle, fields } = r.updateTextStyle as { range: { startIndex: number; endIndex: number }; textStyle: Record<string, unknown>; fields: string };
          at(range.startIndex);
          if (range.endIndex - 1 > slots.length) throw new Error('text style range outside the document');
          for (let i = range.startIndex - 1; i < range.endIndex - 1; i++) {
            for (const f of fields.split(',')) {
              const key = f as keyof Style;
              if (textStyle[f] === undefined || textStyle[f] === false) delete slots[i]!.style[key];
              else (slots[i]!.style as Record<string, unknown>)[key] = f === 'link' ? (textStyle.link as { url: string }).url : true;
            }
          }
        } else if (r.updateParagraphStyle) {
          const { range, paragraphStyle } = r.updateParagraphStyle as { range: { startIndex: number; endIndex: number }; paragraphStyle: { namedStyleType: string } };
          for (const { i } of touching(range.startIndex, range.endIndex)) paraStyle.set(i, paragraphStyle.namedStyleType);
        } else if (r.createParagraphBullets) {
          const { range, bulletPreset } = r.createParagraphBullets as { range: { startIndex: number; endIndex: number }; bulletPreset: string };
          const list = touching(range.startIndex, range.endIndex).map(({ i }) => i);
          // Leading tabs give the nesting level and are removed, as Docs does.
          for (const ord of list) {
            const [s] = paragraphRanges()[ord]!;
            let tabs = 0;
            while ('ch' in slots[s]!.cell && (slots[s]!.cell as { ch: string }).ch === '\t') {
              slots.splice(s, 1);
              tabs++;
            }
            bullets.set(ord, { preset: `${bulletPreset}:${tabs}` });
          }
        } else {
          throw new Error(`unsupported request: ${Object.keys(r)[0]}`);
        }
      }
    },
    requestCount: () => requests,
    paragraphs(): SimParagraph[] {
      return paragraphRanges().map(([a, b], ord) => {
        const cells = slots.slice(a, b);
        const chipOnly = cells.length === 1 && 'chip' in cells[0]!.cell;
        const runs: SimParagraph['runs'] = [];
        for (const s of cells) {
          const text = 'chip' in s.cell ? `[chip ${s.cell.chip}]` : s.cell.ch;
          const last = runs.at(-1);
          if (last && JSON.stringify({ ...last, text: '' }) === JSON.stringify({ text: '', ...s.style })) last.text += text;
          else runs.push({ text, ...s.style });
        }
        const b0 = bullets.get(ord);
        const level = b0 ? Number(b0.preset.split(':')[1]) : 0;
        return {
          runs,
          style: paraStyle.get(ord) ?? 'NORMAL_TEXT',
          ...(b0 ? { bullet: { level, ordered: b0.preset.startsWith('NUMBERED') } } : {}),
          ...(chipOnly ? { chip: (cells[0]!.cell as { chip: string }).chip } : {}),
        };
      });
    },
  };
}
