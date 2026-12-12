import { describe, it, expect } from 'vitest';
import { normalise, wordErrors, corpusWer, summarise } from './transcribe-eval';

// The word error rate used to compare on-device and cloud transcription in the whisper.cpp spike
// (specs/006-whisper-spike). Fictional text only.

describe('normalise', () => {
  it('lower-cases, drops punctuation and collapses whitespace, keeping Swedish letters', () => {
    expect(normalise('  Jag gick till Åre,  och — så blev det Ödmjukt!  ')).toBe('jag gick till åre och så blev det ödmjukt');
  });
  it('treats hyphens and curly quotes as separators or nothing, not as part of a word', () => {
    expect(normalise('en tio-minuters “paus”, don’t go')).toBe('en tio minuters paus dont go');
  });
  it('gives an empty string for nothing but punctuation', () => {
    expect(normalise('… — !')).toBe('');
  });
});

describe('wordErrors (substitutions + insertions + deletions)', () => {
  it('is zero for the same words whatever the case and punctuation', () => {
    expect(wordErrors('Hej, världen.', 'hej världen')).toEqual({ errors: 0, refWords: 2 });
  });
  it('counts a substitution, an insertion and a deletion as one error each', () => {
    expect(wordErrors('a b c d', 'a x c d').errors).toBe(1);
    expect(wordErrors('a b c d', 'a b c d e').errors).toBe(1);
    expect(wordErrors('a b c d', 'a b d').errors).toBe(1);
    expect(wordErrors('a b c d', 'x y').errors).toBe(4);
  });
  it('is not fooled by a repeated word', () => {
    expect(wordErrors('la la la', 'la la').errors).toBe(1);
  });
  it('handles an empty reference or an empty result', () => {
    expect(wordErrors('', '')).toEqual({ errors: 0, refWords: 0 });
    expect(wordErrors('', 'surprise words')).toEqual({ errors: 2, refWords: 0 });
    expect(wordErrors('three whole words', '')).toEqual({ errors: 3, refWords: 3 });
  });
});

describe('corpusWer', () => {
  it('weights each clip by its length (errors over all reference words), not the mean of per-clip rates', () => {
    const short = { reference: 'a b', hypothesis: 'x y' }; // 2 of 2 wrong
    const long = { reference: 'one two three four five six seven eight nine ten', hypothesis: 'one two three four five six seven eight nine ten' };
    expect(corpusWer([short, long])).toBeCloseTo(2 / 12, 5);
  });
  it('is zero for no clips rather than not-a-number', () => {
    expect(corpusWer([])).toBe(0);
  });
});

describe('summarise', () => {
  const row = (o: Partial<{ model: string; threads: number; scriptId: string; locale: string; source: string; audioSeconds: number; transcribeMs: number; text: string }>) => ({
    model: 'base', threads: 4, scriptId: 's1', locale: 'sv-SE', source: 'owner', audioSeconds: 10, transcribeMs: 4000, text: 'hej världen', ...o,
  });
  const scripts = [{ id: 's1', locale: 'sv-SE', text: 'Hej världen' }, { id: 's2', locale: 'en-GB', text: 'Hello world' }];

  it('groups by model, threads, language and audio source, scoring each against its script and giving the real-time factor', () => {
    const out = summarise(scripts, [row({}), row({ scriptId: 's2', locale: 'en-GB', text: 'hello word' })]);
    expect(out).toEqual([
      { model: 'base', threads: 4, locale: 'en-GB', source: 'owner', clips: 1, wer: 0.5, rtf: 0.4 },
      { model: 'base', threads: 4, locale: 'sv-SE', source: 'owner', clips: 1, wer: 0, rtf: 0.4 },
    ]);
  });
  it('skips records that are not transcriptions, such as language-detection results', () => {
    const detect = { mode: 'detect', model: 'tiny', scriptId: 's1', source: 'owner', detected: 'sv=0.9,en=0.0' } as never;
    expect(summarise(scripts, [detect, row({})])).toHaveLength(1);
  });
  it('averages the real-time factor over total audio time, and skips a result with no matching script', () => {
    const out = summarise(scripts, [row({ audioSeconds: 10, transcribeMs: 2000 }), row({ audioSeconds: 30, transcribeMs: 30000 }), row({ scriptId: 'nope' })]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ clips: 2 });
    expect(out[0]!.rtf).toBeCloseTo(32 / 40, 5);
  });
});
