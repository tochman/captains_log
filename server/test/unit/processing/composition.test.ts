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
});
