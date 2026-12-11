// Regenerates test/fixtures/docs/*.json: synthetic Docs bodies with the SHAPE of the owner's
// journal (research.md §R5): chips alone in NORMAL_TEXT paragraphs, blank-paragraph layout.
// All text is fictional (constitution: no real journal content). Run: npx tsx test/fixtures/generate.ts
import { writeFileSync } from 'node:fs';
import { bodyFromBlocks, reindex, type Block, type DocsBody } from '../../src/journal/docs-model';

const chip = { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' };
const d = (date: string): Block => ({ kind: 'date', date, chip });
const t = (text: string): Block => ({ kind: 'text', text });
const _ = { kind: 'blank' } as const;
const day = (date: string, ...entries: string[]): Block[] => [d(date), _, ...entries.flatMap((e) => [t(e), _])];

const fixtures: Record<string, DocsBody> = {
  'empty': bodyFromBlocks([]),
  'two-days': bodyFromBlocks([
    ...day('2026-12-10', 'Fictional: the ferry was late again, so I read on the pier.', 'Later the fog lifted.'),
    ...day('2026-12-09', 'Fictional: baked bread with too much cardamom.'),
  ]),
  'with-introduction': bodyFromBlocks([
    t('Welcome to this fictional journal.'),
    _,
    ...day('2026-12-10', 'Fictional: counted seventeen gulls.'),
  ]),
  'duplicate-newest-marker': bodyFromBlocks([
    ...day('2026-12-10', 'Fictional: first copy.'),
    ...day('2026-12-10', 'Fictional: second copy.'),
  ]),
  'future-newest-marker': bodyFromBlocks([
    ...day('2026-12-20', 'Fictional: written ahead of time.'),
    ...day('2026-12-09', 'Fictional: ordinary day.'),
  ]),
  'old-disorder': bodyFromBlocks([
    ...day('2026-12-10', 'Fictional: tidy top.'),
    ...day('2026-12-08', 'Fictional: a day.'),
    ...day('2026-12-09', 'Fictional: out of order further down.'),
    ...day('2026-12-05', 'Fictional: duplicate below.'),
    ...day('2026-12-05', 'Fictional: duplicate again.'),
  ]),
  'typed-dates-sv-en': bodyFromBlocks([
    t('10 december 2026'), _, t('Fictional: Swedish typed marker.'), _,
    t('December 9, 2026'), _, t('Fictional: US typed marker.'), _,
    t('8 December 2026'), _, t('Fictional: British typed marker.'), _,
    t('2026-12-07'), _, t('Fictional: ISO typed marker.'), _,
  ]),
  'ambiguous-numeric-date': bodyFromBlocks([t('03/12/2026'), _, t('Fictional: which day was this?'), _]),
};

// A chip sharing its paragraph with text (2 such cases in the real archive).
const mixed = bodyFromBlocks([...day('2026-12-10', 'Fictional: plain entry.')]);
const p = mixed.content.find((el) => el.paragraph)!;
p.paragraph!.elements.push({ startIndex: 0, endIndex: 0, textRun: { content: ' – fictional note after the chip' } });
p.paragraph!.elements = [p.paragraph!.elements[0]!, p.paragraph!.elements[2]!, p.paragraph!.elements[1]!];
fixtures['chip-with-text'] = { content: reindex(mixed.content) };

for (const [name, body] of Object.entries(fixtures)) {
  writeFileSync(new URL(`./docs/${name}.json`, import.meta.url), JSON.stringify(body, null, 2) + '\n');
}
console.log(`wrote ${Object.keys(fixtures).length} fixtures`);
