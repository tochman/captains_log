import { describe, it, expect } from 'vitest';
import { chooseLanguage, CLEAR_ENGLISH } from '../../src/transcribe/language';

// The probabilities are the ones measured in specs/007-on-device-transcription/research.md R4.
describe('choosing the language (spec 007 FR-L09)', () => {
  it('takes Swedish when it is likelier, and English when it is clear', () => {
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

  // Owner report 2026-12-13: a Swedish dictation that began with a spoken date was decoded as English. The model's
  // Swedish collapses when a sentence has a month and a year in it, and "English is a little likelier than a little"
  // is no evidence. Measured on this Mac with the same model and the same call, Swedish speech by the text-to-speech voice Alva.
  describe('English has to be clear to win, since Swedish is the main language (owner report 2026-12-13)', () => {
    it('keeps a Swedish sentence with a spoken date as Swedish, though English was a little likelier', () => {
      expect(chooseLanguage({ sv: 0.06, en: 0.14 })).toBe('sv'); // "Skapa ett journalinlägg för den tjugonde mars tjugohundratjugosex."
      expect(chooseLanguage({ sv: 0.05, en: 0.15 })).toBe('sv'); // "Skapa ett inlägg för den tjugonionde mars. Det var en kall dag och jag drack kaffe vid kiosken."
    });
    it('still sends the recording to the cloud when neither language is plausible', () => {
      expect(chooseLanguage({ sv: 0.0, en: 0.07 })).toBe('other');
      expect(chooseLanguage({ sv: 0.02, en: 0.05 })).toBe('other');
    });
    it('still takes English when it is clear, as the owner\'s English recordings were (0.91 to 0.98)', () => {
      expect(chooseLanguage({ sv: 0.0, en: 0.91 })).toBe('en');
      expect(chooseLanguage({ sv: 0.0, en: 1.0 })).toBe('en');
      expect(chooseLanguage({ sv: 0.0, en: CLEAR_ENGLISH })).toBe('en');
    });
    it('keeps Swedish with English words in it as Swedish, even when English is the likelier of the two', () => {
      expect(chooseLanguage({ sv: 0.05, en: 0.35 })).toBe('sv'); // the text-to-speech mixed clip of research R4
      expect(chooseLanguage({ sv: 0.1, en: CLEAR_ENGLISH - 0.01 })).toBe('sv');
    });
    it('does not take English that is clear but not the likelier', () => {
      expect(chooseLanguage({ sv: 0.8, en: 0.6 })).toBe('sv');
    });
  });
});
