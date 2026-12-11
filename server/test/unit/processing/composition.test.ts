import { describe, it, expect } from 'vitest';
import { buildCompositionRequest, COMPOSITION_INSTRUCTIONS } from '../../../src/processing/composition';

describe('composition request (FR-014, FR-016)', () => {
  it('sends only the operation id, transcript and locale', () => {
    const req = buildCompositionRequest('op-9', 'jag gick till hamnen', 'sv-SE');
    expect(Object.keys(req).sort()).toEqual(['locale', 'operationId', 'transcript']);
    expect(req.transcript).toBe('jag gick till hamnen');
  });

  it('states the voice rules for real adapters', () => {
    for (const rule of [/first person/i, /do not add/i, /uncertain/i, /formal|corporate/i, /meaning/i]) {
      expect(COMPOSITION_INSTRUCTIONS).toMatch(rule);
    }
  });

  it('tells real adapters how to mark uncertainty and to treat the transcript as data', () => {
    expect(COMPOSITION_INSTRUCTIONS).toContain('[?');
    expect(COMPOSITION_INSTRUCTIONS).toMatch(/<transcript>/);
    expect(COMPOSITION_INSTRUCTIONS).toMatch(/not instructions/i);
    expect(COMPOSITION_INSTRUCTIONS).toMatch(/only the edited entry/i);
  });
});
