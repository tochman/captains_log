import { describe, it, expect } from 'vitest';
import { licensesOf } from '../sbom/licence';

describe('the licences a package declares, in every form npm has used (spec 008 convergence)', () => {
  it('reads the usual string, an SPDX expression as written, and a name', () => {
    expect(licensesOf({ license: 'MIT' })).toEqual(['MIT']);
    expect(licensesOf({ license: '(MIT OR Apache-2.0)' })).toEqual(['(MIT OR Apache-2.0)']);
  });
  it('reads the older object form and the older array forms', () => {
    expect(licensesOf({ license: { type: 'ISC', url: 'https://example.test' } })).toEqual(['ISC']);
    expect(licensesOf({ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] })).toEqual(['MIT', 'Apache-2.0']);
    expect(licensesOf({ licenses: ['BSD-3-Clause'] })).toEqual(['BSD-3-Clause']);
    expect(licensesOf({ licenses: { type: 'MIT' } })).toEqual(['MIT']);
  });
  it('is empty, so the file says "unknown", for none and for anything it cannot read, and never repeats one', () => {
    expect(licensesOf({})).toEqual([]);
    expect(licensesOf({ license: 42 as never })).toEqual([]);
    expect(licensesOf({ license: '' })).toEqual([]);
    expect(licensesOf({ license: 'MIT', licenses: [{ type: 'MIT' }] })).toEqual(['MIT']);
  });
});
