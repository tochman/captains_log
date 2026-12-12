import { describe, it, expect } from 'vitest';
import { parseTypedDate, markerFor } from '../../../src/journal/date-markers';
import { paragraphs } from '../../../src/journal/docs-model';
import { parseStructure } from '../../../src/journal/structure';
import { loadFixture } from '../../helpers/fixtures';

describe('typed date markers (research.md §R5, US4 scenarios 2–4)', () => {
  it.each([
    ['3 december 2026', '2026-12-03'],
    ['3 December 2026', '2026-12-03'],
    ['December 3, 2026', '2026-12-03'],
    ['december 3 2026', '2026-12-03'],
    ['onsdag 3 december 2026', '2026-12-03'],
    ['Thursday, 3 December 2026', '2026-12-03'],
    ['1 maj 2026', '2026-05-01'],
    ['17 okt. 2026', '2026-10-17'],
    ['Oct 17, 2026', '2026-10-17'],
    ['2026-12-07', '2026-12-07'],
    ['25/12/2026', '2026-12-25'],
    ['12/25/2026', '2026-12-25'],
    ['5.5.2026', '2026-05-05'],
    ['3 December 2026.', '2026-12-03'],
  ])('%s → %s', (text, date) => {
    expect(parseTypedDate(text)).toEqual({ date });
  });

  it('refuses to guess day/month order for an ambiguous numeric date', () => {
    expect(parseTypedDate('03/12/2026')).toEqual({ ambiguous: true });
  });

  it.each(['31 februari 2026', '2026-13-01', 'Met Anna on 3 December 2026', 'december', '3 december', '2026', 'Fictional words'])(
    'is not a marker: %s',
    (text) => {
      expect(parseTypedDate(text)).toBeNull();
    },
  );

  it('a chip sharing its paragraph is a marker only next to punctuation or whitespace', () => {
    const [p] = paragraphs(loadFixture('chip-with-text'));
    expect(p!.chipDate).toBe('2026-12-10');
    expect(markerFor(p!)).toBeNull();
    const punct = { ...p!, block: { kind: 'text' as const, text: ' – ' } };
    expect(markerFor(punct)).toEqual({ date: '2026-12-10' });
  });

  it('prefers the chip value over any displayed text (scenario 3)', () => {
    const [p] = paragraphs(loadFixture('two-days'));
    expect(markerFor(p!)).toEqual({ date: '2026-12-10' });
  });

  it('reads the date from the chip\'s value even when its displayed text says another day (scenario 3)', () => {
    const body = loadFixture('two-days');
    const chip = body.content.flatMap((el) => el.paragraph?.elements ?? []).find((e) => e.dateElement)!;
    chip.dateElement!.dateElementProperties.displayText = 'Dec 25, 2026'; // what a locale or a stale cache might show
    const [p] = paragraphs(body);
    expect(markerFor(p!)).toEqual({ date: '2026-12-10' });
    expect(parseStructure(body).markers[0]!.date).toBe('2026-12-10');
  });

  it('structure finds typed markers in every supported language', () => {
    expect(parseStructure(loadFixture('typed-dates-sv-en')).markers.map((m) => m.date)).toEqual(['2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07']);
  });
});
