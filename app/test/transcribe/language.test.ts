import { describe, it, expect } from 'vitest';
import { chooseLanguage } from '../../src/transcribe/language';

// The probabilities are the ones measured in specs/007-on-device-transcription/research.md R4.
describe('choosing the language (spec 007 FR-L09)', () => {
  it('takes the likelier of Swedish and English', () => {
    expect(chooseLanguage({ sv: 0.948, en: 0.005 })).toBe('sv');
    expect(chooseLanguage({ sv: 0.002, en: 0.977 })).toBe('en');
  });
  it('keeps Swedish with a few English words as Swedish, though the top language of all was Latvian', () => {
    expect(chooseLanguage({ sv: 0.117, en: 0.024 })).toBe('sv');
  });
  it('still decides a short Swedish clip that the model is unsure of', () => {
    expect(chooseLanguage({ sv: 0.234, en: 0.071 })).toBe('sv');
  });
  it('sends a recording where neither is plausible to the cloud', () => {
    expect(chooseLanguage({ sv: 0.03, en: 0.04 })).toBe('other');
    expect(chooseLanguage({ sv: 0.0, en: 0.0 })).toBe('other');
  });
  it('treats a tie as Swedish, the owner\'s main language', () => {
    expect(chooseLanguage({ sv: 0.3, en: 0.3 })).toBe('sv');
  });
});
