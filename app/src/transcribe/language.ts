import type { Language } from './types';

/** Below this, Swedish and English together are too unlikely: the recording is in some other language (research.md R4). */
export const MIN_SV_EN = 0.1;

/**
 * Swedish or English, by comparing only those two: the likelier wins, so Swedish with a few English
 * words stays Swedish. 'other' when neither is plausible (spec 007 FR-L09).
 */
export function chooseLanguage(p: { sv: number; en: number }): Language | 'other' {
  if (p.sv + p.en < MIN_SV_EN) return 'other';
  return p.sv >= p.en ? 'sv' : 'en';
}
