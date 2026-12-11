import { describe, it, expect } from 'vitest';
import { parseUncertainMarkers } from '../../../src/processing/uncertain-markers';

describe('parseUncertainMarkers', () => {
  it('returns plain text unchanged with no spans', () => {
    expect(parseUncertainMarkers('Jag gick till hamnen.')).toEqual({ text: 'Jag gick till hamnen.', uncertainSpans: [] });
  });

  it('strips [?…] markers and reports the kept wording as uncertain spans', () => {
    const r = parseUncertainMarkers('I met [?Ola Svensk] at [?the pier] today.');
    expect(r.text).toBe('I met Ola Svensk at the pier today.');
    expect(r.uncertainSpans).toEqual([
      { start: 6, end: 16 },
      { start: 20, end: 28 },
    ]);
    for (const s of r.uncertainSpans) expect(r.text.slice(s.start, s.end)).not.toMatch(/[[\]?]/);
  });

  it('leaves an unclosed marker as literal text rather than guessing where it ends', () => {
    expect(parseUncertainMarkers('It was [?almost dark.')).toEqual({ text: 'It was [?almost dark.', uncertainSpans: [] });
  });

  it('drops an empty marker without inventing a span', () => {
    expect(parseUncertainMarkers('Yes [?] no')).toEqual({ text: 'Yes  no', uncertainSpans: [] });
  });

  it('trims surrounding whitespace from the whole entry', () => {
    expect(parseUncertainMarkers('\n  Hej [?då]. \n').text).toBe('Hej då.');
  });
});
