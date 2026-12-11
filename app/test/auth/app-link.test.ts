import { describe, it, expect } from 'vitest';
import { parseAppLink } from '../../src/auth/app-link';

const base = 'https://log.example.test';

describe('App Link return (research.md §R1)', () => {
  it('reads the sign-in code and Google results', () => {
    expect(parseAppLink(`${base}/app/oauth-return?code=abc`, base)).toEqual({ kind: 'signin', code: 'abc' });
    expect(parseAppLink(`${base}/app/oauth-return?error=cancelled`, base)).toEqual({ kind: 'signin-cancelled' });
    for (const r of ['connected', 'cancelled', 'error', 'setup-failed'] as const) {
      expect(parseAppLink(`${base}/app/oauth-return?google=${r}`, base)).toEqual({ kind: 'google', result: r });
    }
  });

  it('ignores links from other hosts or paths and unknown results', () => {
    expect(parseAppLink('https://evil.test/app/oauth-return?code=abc', base)).toBeNull();
    expect(parseAppLink(`${base}/elsewhere?code=abc`, base)).toBeNull();
    expect(parseAppLink(`${base}/app/oauth-return?google=weird`, base)).toBeNull();
    expect(parseAppLink(`${base}/app/oauth-return`, base)).toBeNull();
    expect(parseAppLink('not a url', base)).toBeNull();
  });
});
