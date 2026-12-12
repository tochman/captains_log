import { describe, it, expect } from 'vitest';
import { paragraphs, paragraphOf, type DocsBody } from '../../../src/journal/docs-model';
import { loadFixture } from '../../helpers/fixtures';

describe('docs model', () => {
  it('reads chips without format/locale and keeps a non-blank final paragraph', () => {
    const body: DocsBody = {
      content: [
        { endIndex: 1, sectionBreak: {} },
        {
          startIndex: 1,
          endIndex: 3,
          paragraph: { elements: [{ startIndex: 1, endIndex: 2, dateElement: { dateElementProperties: { timestamp: '2026-12-10T12:00:00Z' } } }, { startIndex: 2, endIndex: 3, textRun: { content: '\n' } }] },
        },
        { startIndex: 3, endIndex: 8, paragraph: { elements: [{ startIndex: 3, endIndex: 8, textRun: { content: 'Last\n' } }] } },
      ],
    };
    expect(paragraphs(body).map((p) => p.block)).toEqual([
      { kind: 'date', date: '2026-12-10', chip: { dateFormat: '', locale: '' } },
      { kind: 'text', text: 'Last' },
    ]);
  });

  it('reads one structural element the same way the whole body is read (also used by the archive import)', () => {
    const body = loadFixture('two-days');
    const viaBody = paragraphs(body);
    const viaElements = body.content.flatMap((el) => (paragraphOf(el) ? [paragraphOf(el)!] : []));
    expect(viaElements.slice(0, viaBody.length)).toEqual(viaBody);
    expect(paragraphOf({ endIndex: 1, sectionBreak: {} })).toBeNull(); // not a paragraph
  });
});
