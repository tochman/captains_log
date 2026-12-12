import { describe, it, expect } from 'vitest';
import { readArchive, type RichParagraph } from '../../src/archive/read-archive';
import { planMonths, type MonthPlan } from '../../src/archive/plan';
import { buildMonthRequests, MAX_REQUESTS_PER_BATCH } from '../../src/archive/requests';
import { createSimDoc, type SimParagraph } from '../helpers/docs-sim';
import { body, para, marker, blank, styled, bulleted, lists } from '../helpers/archive';

const CHIP = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const monthOf = (items: Parameters<typeof body>[0]): MonthPlan => planMonths(readArchive(body(items), lists)).months[0]!;

type Run = SimParagraph['runs'][number];
const merge = (runs: Run[]) =>
  runs.reduce<Run[]>((out, r) => {
    const last = out.at(-1);
    if (last && JSON.stringify({ ...last, text: '' }) === JSON.stringify({ ...r, text: '' })) last.text += r.text;
    else out.push({ ...r });
    return out;
  }, []);
const fromPlan = (p: RichParagraph): SimParagraph => ({
  runs: merge(p.runs.map((r) => ({ ...r }))),
  style: p.style,
  ...(p.bullet ? { bullet: p.bullet } : {}),
});
/** What the finished document should contain: each day as marker, blank, paragraphs, blank; then the document's own last paragraph. */
const expected = (m: MonthPlan): SimParagraph[] => [
  ...m.days.flatMap((d): SimParagraph[] => [
    { runs: [{ text: `[chip ${d.date}]` }], style: 'NORMAL_TEXT', chip: d.date },
    { runs: [], style: 'NORMAL_TEXT' },
    ...d.paragraphs.map(fromPlan),
    { runs: [], style: 'NORMAL_TEXT' },
  ]),
  { runs: [], style: 'NORMAL_TEXT' },
];
function build(m: MonthPlan) {
  const doc = createSimDoc();
  const batches = buildMonthRequests(m, CHIP);
  for (const b of batches) doc.apply(b);
  return { doc, batches, result: doc.paragraphs() };
}

describe('building a month document (FR-A05, FR-A06)', () => {
  it('lays each day out as the app does: a date chip alone, a blank, the paragraphs, a blank; newest day first', () => {
    const m = monthOf([marker('2026-09-01'), para('Older.'), blank(), para('Second paragraph.'), marker('2026-09-02'), para('Newer.')]);
    expect(m.days.map((d) => d.date)).toEqual(['2026-09-02', '2026-09-01']);
    expect(build(m).result).toEqual(expected(m));
  });

  it('writes the date chip with the manifest\'s format and locale, no time, at noon UTC', () => {
    const m = monthOf([marker('2026-09-02'), para('Entry.')]);
    const chips = buildMonthRequests(m, { dateFormat: 'DATE_FORMAT_ISO8601', locale: 'sv' }).flat().filter((r) => 'insertDate' in r) as { insertDate: { dateElementProperties: object } }[];
    expect(chips).toHaveLength(1);
    expect(chips[0]!.insertDate.dateElementProperties).toEqual({ timestamp: '2026-09-02T12:00:00Z', dateFormat: 'DATE_FORMAT_ISO8601', locale: 'sv', timeFormat: 'TIME_FORMAT_DISABLED' });
  });

  it('carries bold, italic, underline, strikethrough and links on exactly the text they covered', () => {
    const m = monthOf([marker('2026-09-02'), para('Plain ', { text: 'bold', bold: true }, ' ', { text: 'bi', bold: true, italic: true }, ' ', { text: 'link', link: 'https://example.test/a?b=1&c=2', underline: true }, ' ', { text: 'gone', strikethrough: true }, ' ', { text: 'u', underline: true }, ' plain.')]);
    const { result } = build(m);
    expect(result).toEqual(expected(m));
    expect(result[2]!.runs.map((r) => r.text).join('')).toBe('Plain bold bi link gone u plain.');
    expect(result[2]!.runs.filter((r) => r.bold).map((r) => r.text)).toEqual(['bold', 'bi']);
  });

  it('does not let styling bleed into the paragraphs around it', () => {
    const m = monthOf([marker('2026-09-02'), para({ text: 'All bold', bold: true }), para('Then plain.'), para({ text: 'Link only', link: 'https://example.test/' })]);
    const { result } = build(m);
    expect(result).toEqual(expected(m));
    expect(result[3]!.runs).toEqual([{ text: 'Then plain.' }]);
    expect(result[1]!.runs).toEqual([]); // the blank after the marker is plain too
  });

  it('keeps headings as headings and everything else as normal text', () => {
    const m = monthOf([marker('2026-09-02'), styled('HEADING_1', 'Big'), para('Body.'), styled('HEADING_3', 'Small')]);
    expect(build(m).result.map((p) => p.style).slice(2, 5)).toEqual(['HEADING_1', 'NORMAL_TEXT', 'HEADING_3']);
    expect(build(m).result).toEqual(expected(m));
  });

  it('keeps bullet lists: nesting, numbered versus bulleted, and a list ended by an ordinary paragraph', () => {
    const m = monthOf([
      marker('2026-09-02'),
      para('Before.'),
      bulleted('disc', 0, 'One'),
      bulleted('disc', 1, 'Nested'),
      bulleted('disc', 2, 'Deeper'),
      bulleted('disc', 0, 'Two'),
      para('Between.'),
      bulleted('numbers', 0, 'First'),
      bulleted('numbers', 0, 'Second'),
    ]);
    const { result } = build(m);
    expect(result).toEqual(expected(m));
    expect(result.filter((p) => p.bullet).map((p) => [p.runs.map((r) => r.text).join(''), p.bullet!.level, p.bullet!.ordered])).toEqual([
      ['One', 0, false],
      ['Nested', 1, false],
      ['Deeper', 2, false],
      ['Two', 0, false],
      ['First', 0, true],
      ['Second', 0, true],
    ]);
    expect(result.some((p) => p.runs.some((r) => r.text.includes('\t')))).toBe(false); // the nesting tabs are gone
  });

  it('counts text the way Docs does (UTF-16), so emoji and accents do not shift what follows', () => {
    const m = monthOf([marker('2026-09-02'), para('Café 😀 ', { text: 'bold 😀', bold: true }, ' end'), para('Åsa ', { text: 'länk', link: 'https://example.test/å' })]);
    expect(build(m).result).toEqual(expected(m));
  });

  it('splits a long month into batches that each stay within the request limit, with the same result', () => {
    const items: Parameters<typeof body>[0] = [];
    for (let d = 28; d >= 1; d--) {
      items.push(marker(`2026-09-${String(d).padStart(2, '0')}`));
      for (let k = 0; k < 40; k++) items.push(para(`Day ${d} paragraph ${k} `, { text: 'b', bold: true }), blank());
    }
    const m = monthOf(items);
    const { batches, result } = build(m);
    expect(batches.length).toBeGreaterThan(3);
    for (const b of batches) expect(b.length).toBeLessThanOrEqual(MAX_REQUESTS_PER_BATCH);
    expect(result).toEqual(expected(m));
  }, 30_000);

  it('puts the lists last, last to first, so removing nesting tabs cannot move what is still to be styled', () => {
    const m = monthOf([marker('2026-09-02'), bulleted('disc', 1, 'a'), bulleted('disc', 0, 'b'), para('mid'), bulleted('numbers', 2, 'c'), bulleted('numbers', 0, 'd')]);
    const batches = buildMonthRequests(m, CHIP);
    const flat = batches.flat();
    const firstBullet = flat.findIndex((r) => 'createParagraphBullets' in r);
    expect(flat.slice(firstBullet).every((r) => 'createParagraphBullets' in r)).toBe(true);
    const starts = flat.slice(firstBullet).map((r) => (r as { createParagraphBullets: { range: { startIndex: number } } }).createParagraphBullets.range.startIndex);
    expect(starts).toEqual([...starts].sort((a, b) => b - a));
    expect(build(m).result).toEqual(expected(m));
  });
});
