import { describe, it, expect } from 'vitest';
import { readArchive, type RichParagraph } from '../../src/archive/read-archive';
import { planMonths } from '../../src/archive/plan';
import { body, para, marker, blank, lists } from '../helpers/archive';

const plan = (items: Parameters<typeof body>[0]) => planMonths(readArchive(body(items), lists));
const text = (p: RichParagraph) => p.runs.map((r) => r.text).join('');
const day = (m: ReturnType<typeof plan>['months'][number], i: number) => m.days[i]!.paragraphs.map(text);

describe('planning the monthly documents (FR-A04, FR-A05)', () => {
  it('groups the days into months, oldest month first, each day newest first, with the names from spec 001', () => {
    const p = plan([
      marker('2026-09-02'), para('Sep two.'),
      marker('2026-09-01'), para('Sep one.'),
      marker('2026-08-31'), para('Aug last.'),
      marker('2025-12-31'), para('Last year.'),
    ]);
    expect(p.months.map((m) => [m.year, m.month, m.title])).toEqual([
      [2025, 12, '2025-12 December'],
      [2026, 8, '2026-08 August'],
      [2026, 9, '2026-09 September'],
    ]);
    expect(p.months[2]!.days.map((d) => d.date)).toEqual(['2026-09-02', '2026-09-01']);
  });

  it('merges a repeated date into one day, in the order the parts appear, and lists it', () => {
    const p = plan([
      marker('2026-09-02'), para('Later part of the second.'),
      marker('2026-09-01'), para('First.'),
      marker('2026-09-02'), para('Earlier part, written below by mistake.'),
    ]);
    const sep = p.months[0]!;
    expect(sep.days.map((d) => d.date)).toEqual(['2026-09-02', '2026-09-01']);
    expect(day(sep, 0)).toEqual(['Later part of the second.', '', 'Earlier part, written below by mistake.']); // one blank between the parts
    expect(p.merged).toEqual(['2026-09-02']);
  });

  it('puts a day that is out of order where it belongs, and lists it', () => {
    const p = plan([
      marker('2026-09-05'), para('Five.'),
      marker('2026-09-03'), para('Three.'),
      marker('2026-09-04'), para('Four, below three.'),
      marker('2026-09-02'), para('Two.'),
    ]);
    expect(p.months[0]!.days.map((d) => d.date)).toEqual(['2026-09-05', '2026-09-04', '2026-09-03', '2026-09-02']);
    expect(p.reordered).toEqual(['2026-09-04']); // the one that came after an older day
  });

  it('reports nothing when there is nothing to merge or reorder', () => {
    const p = plan([marker('2026-09-02'), para('Two.'), marker('2026-09-01'), para('One.')]);
    expect(p.merged).toEqual([]);
    expect(p.reordered).toEqual([]);
  });

  it('drops the blank paragraphs at the start and end of a day, and keeps the ones inside it', () => {
    const p = plan([marker('2026-09-02'), blank(), para('One.'), blank(), para('Two.'), blank(), blank()]);
    expect(day(p.months[0]!, 0)).toEqual(['One.', '', 'Two.']);
  });

  it('keeps a day that has a marker and nothing under it', () => {
    const p = plan([marker('2026-09-02'), marker('2026-09-01'), para('Only this.')]);
    expect(p.months[0]!.days.map((d) => [d.date, d.paragraphs.length])).toEqual([['2026-09-02', 0], ['2026-09-01', 1]]);
  });

  it('counts the days and the written paragraphs of each month, for checking the copy afterwards', () => {
    const p = plan([marker('2026-09-02'), para('A.'), blank(), para('B.'), marker('2026-09-01'), para('C.')]);
    expect(p.months[0]).toMatchObject({ dayCount: 2, writtenParagraphs: 3 });
  });

  it('plans nothing for an archive with no days', () => {
    expect(plan([para('Only an introduction.')]).months).toEqual([]);
  });
});
