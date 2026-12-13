import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Colour contrast cannot be computed by axe in jsdom, so it is computed here from the design tokens (WCAG 2.x, constitution IX).
const css = readFileSync(join(__dirname, '../../src/ui/tokens.css'), 'utf8');
const token = (name: string) => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`token ${name} not found`);
  return m[1]!;
};
const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('text contrast of the tokens that carry small text (spec 008 SC-006, FR-S13; spec 009 FR-D15)', () => {
  it.each([
    ['cl-text-muted', 'cl-panel-raised', 'the quiet lines in the Software information and date blocks, on their raised panels'],
    ['cl-text-muted', 'cl-panel', 'the same lines on a plain panel'],
  ])('%s on %s is at least 4.5:1 (%s)', (fg, bg) => {
    expect(ratio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('the ordinary text colour is better still on both panels', () => {
    for (const bg of ['cl-panel', 'cl-panel-raised']) expect(ratio(token('cl-text'), token(bg))).toBeGreaterThanOrEqual(7);
  });
});
