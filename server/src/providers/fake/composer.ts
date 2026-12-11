import type { Composer, UncertainSpan } from '../../processing/ports';
import { faultGate } from './faults';

/**
 * Deterministic stand-in for the language model: removes immediately repeated words,
 * capitalises the first letter, and reports `??word??` passages as uncertain (kept, not replaced).
 */
export function createFakeComposer(faults: string[] = []): Composer {
  const gate = faultGate(faults, 'llm');
  return {
    async compose({ transcript }) {
      gate();
      const deduped = transcript.replace(/\b(\w+)(\s+\1\b)+/gi, '$1');
      const capitalised = deduped.charAt(0).toUpperCase() + deduped.slice(1);
      const uncertainSpans: UncertainSpan[] = [];
      let text = '';
      let last = 0;
      for (const m of capitalised.matchAll(/\?\?(.+?)\?\?/g)) {
        text += capitalised.slice(last, m.index);
        uncertainSpans.push({ start: text.length, end: text.length + m[1]!.length });
        text += m[1];
        last = m.index! + m[0].length;
      }
      text += capitalised.slice(last);
      return { text, uncertainSpans };
    },
  };
}
