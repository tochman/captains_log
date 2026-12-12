import { describe, it, expect } from 'vitest';
import { parseStructure } from '../../../src/journal/structure';
import { bodyEndingInText, loadFixture } from '../../helpers/fixtures';

describe('structure parser — chip markers', () => {
  it('finds chip markers newest first', () => {
    const s = parseStructure(loadFixture('two-days'));
    expect(s.markers.map((m) => m.date)).toEqual(['2026-12-10', '2026-12-09']);
    expect(s.introduction).toEqual([]);
  });

  it('treats everything before the first marker as the introduction (FR-024)', () => {
    const s = parseStructure(loadFixture('with-introduction'));
    expect(s.introduction.map((p) => p.block.kind)).toEqual(['text', 'blank']);
    expect(s.markers[0]!.startIndex).toBe(s.introduction.at(-1)!.endIndex);
  });

  it('says where the document ends and whether its last paragraph has text (FR-022, FR-024)', () => {
    const blank = parseStructure(loadFixture('two-days'));
    expect(blank.endsWithText).toBe(false);
    const last = loadFixture('two-days').content.at(-1)!;
    expect(blank.endIndex).toBe(last.startIndex); // the start of the blank terminator
    const text = bodyEndingInText([{ kind: 'text', text: 'Welcome intro.' }]);
    const s = parseStructure(text);
    expect(s.endsWithText).toBe(true);
    expect(s.endIndex).toBe(text.content.at(-1)!.endIndex - 1); // after the text, before the final newline
  });

  it('handles an empty document', () => {
    const s = parseStructure(loadFixture('empty'));
    expect(s.markers).toEqual([]);
    expect(s.endIndex).toBe(1);
  });
});

it('treats a body without paragraphs as empty', () => {
  expect(parseStructure({ content: [{ endIndex: 1, sectionBreak: {} }] }).endIndex).toBe(1);
});
