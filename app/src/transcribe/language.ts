import type { Language } from './types';

/** Below this, Swedish and English together are too unlikely: the recording is in some other language (research.md R4). */
export const MIN_SV_EN = 0.1;

/**
 * English wins only when the model is clear about it. The owner's English recordings scored 0.91 to 0.98; a Swedish
 * dictation that has a spoken date in it can score about 0.15 for English and 0.05 for Swedish, which is a guess and
 * not a finding (owner report 2026-12-13: it was decoded as English).
 */
export const CLEAR_ENGLISH = 0.5;

/**
 * Swedish or English, from the probabilities of those two. Swedish is the main language, so it wins unless English is
 * both the likelier and clear, which keeps Swedish with a few English words, or with a date in it, Swedish.
 * 'other' when neither is plausible (spec 007 FR-L09).
 */
export function chooseLanguage(p: { sv: number; en: number }): Language | 'other' {
  if (p.sv + p.en < MIN_SV_EN) return 'other';
  return p.en >= CLEAR_ENGLISH && p.en > p.sv ? 'en' : 'sv';
}
