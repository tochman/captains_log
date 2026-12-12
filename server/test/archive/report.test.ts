import { describe, it, expect } from 'vitest';
import { readArchive } from '../../src/archive/read-archive';
import { planMonths } from '../../src/archive/plan';
import { buildReport } from '../../src/archive/report';
import { body, para, marker, blank, table, chipEl, lists } from '../helpers/archive';

const report = (items: Parameters<typeof body>[0], o: { drop?: string[]; tabCount?: number } = {}) => {
  const read = readArchive(body(items), lists);
  return buildReport(read, planMonths(read), { drop: o.drop ?? [], tabCount: o.tabCount ?? 1 });
};

describe('the structural report (FR-A02, FR-A03)', () => {
  it('gives counts, months and dates, and no entry text', () => {
    const r = report([
      para('Fictional introduction line.'),
      marker('2026-09-02'), para('SECRET-ENTRY alpha ', chipEl('2026-09-01'), ' beta'), para({ text: 'link text', link: 'https://example.test/SECRET-URL' }),
      marker('2026-09-03'), para('SECRET-ENTRY gamma'),
      marker('2026-09-03'), para('SECRET-ENTRY delta'),
      marker('2026-08-01'), blank(), para('SECRET-ENTRY epsilon'),
    ]);
    const text = r.lines.join('\n');
    expect(text).not.toMatch(/SECRET|Fictional|example\.test|link text/);
    expect(text).toContain('2026-08 August: 1 days');
    expect(text).toContain('2026-09 September: 2 days');
    expect(text).toContain('Introduction: 1 paragraphs');
    expect(text).toContain('Merged repeated dates: 2026-09-03');
    expect(text).toContain('Put in order: 2026-09-03');
    expect(text).toContain('Inline date chips: 1');
    expect(r.blockers).toEqual([]);
  });

  it('blocks writing on unreadable markers, by their order only', () => {
    const r = report([marker('2026-09-02'), para('Entry.'), para('03/12/2026'), para('More.')]);
    expect(r.blockers).toEqual(['1 marker cannot be read to one date: marker no. 2']);
    expect(r.lines.join('\n')).toContain('marker no. 2');
  });

  it('blocks writing on unsupported elements until each kind is named in --drop', () => {
    const items = [marker('2026-09-02'), table(), table(), para({ pageBreak: {} })];
    const blocked = report(items);
    expect(blocked.lines.join('\n')).toContain('table: 2');
    expect(blocked.blockers).toEqual(['unsupported elements need --drop=pageBreak,table']);
    expect(report(items, { drop: ['table'] }).blockers).toEqual(['unsupported elements need --drop=pageBreak']);
    expect(report(items, { drop: ['table', 'pageBreak'] }).blockers).toEqual([]);
  });

  it('warns about more than one tab and about a --drop kind that does not exist', () => {
    const r = report([marker('2026-09-02'), para('Entry.')], { tabCount: 3, drop: ['tabel'] });
    expect(r.lines.join('\n')).toContain('Tabs: 3');
    expect(r.blockers).toEqual(['unknown kind in --drop: tabel']);
  });

  it('says plainly when there are no dated days', () => {
    expect(report([para('Only words.')]).blockers).toEqual(['no dated days were found']);
  });
});
