import { describe, it, expect } from 'vitest';
import { parseStructure } from '../../../src/journal/structure';
import { loadFixture } from '../../helpers/fixtures';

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

  it('handles an empty document', () => {
    const s = parseStructure(loadFixture('empty'));
    expect(s.markers).toEqual([]);
    expect(s.endIndex).toBe(1);
  });
});

it('treats a body without paragraphs as empty', () => {
  expect(parseStructure({ content: [{ endIndex: 1, sectionBreak: {} }] }).endIndex).toBe(1);
});
