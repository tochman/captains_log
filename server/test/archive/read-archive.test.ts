import { describe, it, expect } from 'vitest';
import { readArchive } from '../../src/archive/read-archive';
import { body, para, marker, blank, styled, bulleted, table, pageBreakPara, chipEl, lists } from '../helpers/archive';

const read = (items: Parameters<typeof body>[0]) => readArchive(body(items), lists);
const texts = (p: { runs: { text: string }[] }) => p.runs.map((r) => r.text).join('');

describe('reading the archive (FR-A05, FR-A07)', () => {
  it('counts what comes before the first marker as the introduction and does not keep it', () => {
    const r = read([para('Fictional welcome.'), blank(), para('Another intro line.'), marker('2026-09-30'), blank(), para('Entry.'), blank()]);
    expect(r.introduction).toBe(3);
    expect(r.sections.map((s) => s.date)).toEqual(['2026-09-30']);
    expect(r.sections[0]!.paragraphs.map(texts)).toEqual(['', 'Entry.', '']);
  });

  it('finds markers as date chips and as typed dates in the supported languages, in document order', () => {
    const r = read([
      marker('2026-09-30'),
      para('Entry one.'),
      para('3 december 2026'),
      para('Entry two.'),
      para('December 2, 2026'),
      para('Entry three.'),
    ]);
    expect(r.sections.map((s) => s.date)).toEqual(['2026-09-30', '2026-12-03', '2026-12-02']);
    expect(r.sections.map((s) => s.markerOrdinal)).toEqual([1, 2, 3]);
  });

  it('keeps the text, with bold, italic, underline, strikethrough and links on the runs they cover', () => {
    const r = read([marker('2026-09-30'), para('Plain, ', { text: 'bold', bold: true }, ' and ', { text: 'both', bold: true, italic: true }, ' ', { text: 'a link', link: 'https://example.test/x', underline: true }, ' ', { text: 'gone', strikethrough: true }, '.')]);
    const p = r.sections[0]!.paragraphs[0]!;
    expect(texts(p)).toBe('Plain, bold and both a link gone.');
    expect(p.runs.find((x) => x.text === 'bold')).toMatchObject({ bold: true });
    expect(p.runs.find((x) => x.text === 'both')).toMatchObject({ bold: true, italic: true });
    expect(p.runs.find((x) => x.text === 'a link')).toMatchObject({ link: 'https://example.test/x', underline: true });
    expect(p.runs.find((x) => x.text === 'gone')).toMatchObject({ strikethrough: true });
    expect(p.runs.find((x) => x.text === 'Plain, ')).toEqual({ text: 'Plain, ' }); // no stray flags
  });

  it('keeps headings and bullet lists, with their nesting and whether they are numbered', () => {
    const r = read([marker('2026-09-30'), styled('HEADING_2', 'A heading'), bulleted('disc', 0, 'One'), bulleted('disc', 1, 'Nested'), bulleted('numbers', 0, 'First')]);
    const [h, a, b, c] = r.sections[0]!.paragraphs;
    expect(h).toMatchObject({ style: 'HEADING_2' });
    expect(a!.bullet).toEqual({ level: 0, ordered: false });
    expect(b!.bullet).toEqual({ level: 1, ordered: false });
    expect(c!.bullet).toEqual({ level: 0, ordered: true });
    expect(texts(a!)).toBe('One');
  });

  it('turns a date chip inside an ordinary paragraph into its displayed text, and counts it', () => {
    const r = read([marker('2026-09-30'), para('We met on ', chipEl('2026-09-01'), ' at the pier.'), para(chipEl('2026-09-02'), ' and then home.')]);
    expect(r.sections[0]!.paragraphs.map(texts)).toEqual(['We met on Shown 2026-09-01 at the pier.', 'Shown 2026-09-02 and then home.']);
    expect(r.inlineDateChips).toBe(2);
    expect(r.sections).toHaveLength(1); // a chip sharing its paragraph with words is not a marker
  });

  it('counts, by kind and without copying them, what the copy cannot carry: only inside the days', () => {
    const r = read([
      table(), // in the introduction: not copied, so not counted
      marker('2026-09-30'),
      table(),
      pageBreakPara(),
      para('Text ', { inlineObjectElement: { inlineObjectId: 'kix.1' } }, ' more'),
      para({ footnoteReference: { footnoteId: 'f1' } }),
      para({ person: { personId: 'p1' } }),
      para({ richLink: { richLinkId: 'r1' } }),
      para({ horizontalRule: {} }),
      para({ equation: {} }),
    ]);
    expect(r.unsupported).toEqual({ table: 1, pageBreak: 1, image: 1, footnote: 1, person: 1, richLink: 1, horizontalRule: 1, equation: 1 });
  });

  it('lists a marker it cannot read to one date, by its order among the markers, and does not start a day for it', () => {
    const r = read([marker('2026-09-30'), para('Entry.'), para('03/12/2026'), para('Under the unreadable one.'), marker('2026-09-29'), para('Next.')]);
    expect(r.ambiguous).toEqual([2]);
    expect(r.sections.map((s) => s.date)).toEqual(['2026-09-30', '2026-09-29']);
    expect(r.sections[0]!.paragraphs.map(texts)).toEqual(['Entry.', '03/12/2026', 'Under the unreadable one.']); // nothing is lost
  });

  it('copes with an empty document and one without markers', () => {
    expect(read([])).toMatchObject({ introduction: 0, sections: [], ambiguous: [] });
    expect(read([para('Only words.')])).toMatchObject({ introduction: 1, sections: [] });
  });
});
