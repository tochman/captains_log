import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Owner decision 2026-12-12: no unrequested leftovers. `.cl-strip` styled a status strip that was removed.
describe('stylesheet', () => {
  it('has no rule for a class the app no longer uses (.cl-strip)', () => {
    const css = readFileSync(join(__dirname, '../../src/ui/app.css'), 'utf8');
    const src = readdirSync(join(__dirname, '../../src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(join(__dirname, '../../src', f), 'utf8')).join('\n');
    expect(src).not.toContain('cl-strip');
    expect(css).not.toContain('.cl-strip');
  });
});
