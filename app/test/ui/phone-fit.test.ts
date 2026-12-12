import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Owner feedback 2026-12-12, on a 384 dp wide phone: the owner's name wrapped mid-word in the
// header ("THOMA / S"), and the title, screen titles, buttons and panels were simply too big.
// jsdom has no layout, so these pin the CSS values that were chosen by looking at the phone.
const read = (f: string) => readFileSync(join(__dirname, '../../src/ui', f), 'utf8');
const css = `${read('tokens.css')}\n${read('app.css')}`.replace(/\/\*[\s\S]*?\*\//g, '');
/** Declarations of every rule whose selector list contains `selector` (grouped selectors included). */
const rule = (selector: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(',').some((part) => part.trim() === selector))
    .map((m) => m[2])
    .join('\n');
const rem = (selector: string, prop = 'font-size') => {
  const m = rule(selector).match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([\\d.]+)rem`));
  expect(m, `${selector} ${prop} in rem`).not.toBeNull();
  return Number(m![1]);
};

describe('a tablet that rotates anyway (T164, Android 16 ignores the portrait lock on screens of 600 dp or more)', () => {
  const landscape = css.match(/@media\s*\(orientation:\s*landscape\)\s*and\s*\(min-width:\s*600px\)\s*\{([\s\S]*?\n\})/)?.[1] ?? '';

  it('keeps the app a portrait-width column in the middle of the screen', () => {
    expect(landscape).toMatch(/\.cl-shell\s*\{[^}]*max-width:\s*(\d+)px/);
    const width = Number(landscape.match(/\.cl-shell\s*\{[^}]*max-width:\s*(\d+)px/)![1]);
    expect(width).toBeGreaterThanOrEqual(420); // wide enough for the phone layout
    expect(width).toBeLessThanOrEqual(560); // narrow enough to stay a portrait column
    expect(landscape).toMatch(/\.cl-shell\s*\{[^}]*margin-inline:\s*auto/);
  });

  it('applies only in landscape on a wide screen, so phones and portrait tablets are untouched', () => {
    const outsideMedia = css.replace(/@media[^{]*\{[\s\S]*?\n\}/g, '');
    expect(outsideMedia).not.toMatch(/\.cl-shell\s*\{[^}]*max-width/); // not in the base rule
  });
});

describe('header (owner, 2026-12-12)', () => {
  it('has two rows: title and bars, then the owner name or subtitle on one line', () => {
    expect(rule('.cl-header')).toMatch(/grid-template-rows:\s*auto auto/);
    expect(rule('.cl-header__cap')).toMatch(/grid-row:\s*1 \/ span 2/);
    for (const second of ['.cl-header__owner', '.cl-header__subtitle']) {
      expect(rule(second), second).toMatch(/grid-row:\s*2/);
      expect(rule(second), second).toMatch(/grid-column:\s*2 \/ -1/);
    }
  });

  it('never breaks the owner name mid-word: one line, ending in an ellipsis when it is too long', () => {
    const name = rule('.cl-header__owner-name');
    expect(name).toMatch(/white-space:\s*nowrap/);
    expect(name).toMatch(/text-overflow:\s*ellipsis/);
    expect(name).not.toMatch(/line-clamp/);
    expect(name).not.toMatch(/overflow-wrap:\s*anywhere/);
  });
});

describe('sizes for a phone (owner, 2026-12-12)', () => {
  it('keeps the title, screen titles and panel titles in proportion to a 384 dp screen', () => {
    const title = rule('.cl-header h1').match(/font-size:\s*clamp\(([\d.]+)rem,\s*([\d.]+)vw,\s*([\d.]+)rem\)/);
    expect(title).not.toBeNull();
    expect(Number(title![3])).toBeLessThanOrEqual(2);
    expect(Number(title![2])).toBeLessThanOrEqual(5.8);
    expect(rem('.cl-screen-title h2')).toBeLessThanOrEqual(1.35);
    expect(rem('.cl-screen-title__meta')).toBeLessThanOrEqual(0.9);
    expect(rem('.cl-main .lcars-panel__title')).toBeLessThanOrEqual(1.05);
    expect(rem('.cl-callout__title')).toBeLessThanOrEqual(1.1);
  });

  it('sets body text smaller than the desktop default, but never below 14 px', () => {
    const size = rem('.cl-main');
    expect(size).toBeLessThanOrEqual(0.95);
    expect(size).toBeGreaterThanOrEqual(0.875);
  });

  it('keeps button labels at one size that fits two buttons side by side (Approve & save, Disconnect Google)', () => {
    expect(rem('.lcars-button')).toBeLessThanOrEqual(1);
    expect(rem('.cl-playback__toggle')).toBeLessThanOrEqual(1);
    expect(rule('.lcars-button')).toMatch(/padding:\s*0\.4rem 0\.9rem/);
  });

  it('trims the record screen: state line, timer, record label, hint', () => {
    expect(rem('.cl-stage .lcars-status')).toBeLessThanOrEqual(1.4);
    expect(rem('.cl-timer')).toBeLessThanOrEqual(1.35);
    expect(rem('.cl-record')).toBeLessThanOrEqual(1.4);
    expect(rem('.cl-stage__hint')).toBeLessThanOrEqual(0.9);
  });

  it('makes the bottom navigation compact without going under a 48 px touch target', () => {
    const height = Number(rule('.cl-nav__item').match(/min-height:\s*(\d+)px/)![1]);
    expect(height).toBeGreaterThanOrEqual(48);
    expect(height).toBeLessThanOrEqual(54);
    expect(rem('.cl-nav__item')).toBeLessThanOrEqual(0.95);
  });

  it('never breaks a button label in the middle of a word ("DISCAR / D"), and keeps each button as wide as its label', () => {
    expect(rule('.lcars-button')).toMatch(/overflow-wrap:\s*normal/);
    expect(rule('.cl-actions > .lcars-button')).toMatch(/flex:\s*1 1 auto/);
    expect(rule('.cl-pending__item .cl-actions > .lcars-button')).toMatch(/flex:\s*1 1 auto/);
  });

  it('shows the whole detail line of the Google Docs card ("Captain\'s Log journal"), wrapping rather than cutting it off', () => {
    const detail = rule('.cl-destination > div > span');
    expect(detail).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(detail).not.toMatch(/white-space:\s*nowrap/);
  });

  it('gives the folding rows (original transcription, privacy providers) a 48 px touch target (FR-048)', () => {
    for (const selector of ['.cl-accordion summary', '.cl-privacy summary']) {
      expect(rule(selector), selector).toMatch(/min-height:\s*48px/);
    }
  });

  it('keeps every button and the playback toggle at least 48 px tall', () => {
    expect(rule('.lcars-button')).toMatch(/min-height:\s*48px/);
    expect(rule('.cl-playback__toggle')).toMatch(/min-height:\s*48px/);
  });
});

describe('the journal index (spec 005, FR-J11)', () => {
  it('gives every year and month control a 48 px touch target, full width so a thumb cannot miss', () => {
    for (const selector of ['.cl-index__toggle', '.cl-index__link']) {
      expect(rule(selector), selector).toMatch(/min-height:\s*48px/);
      expect(rule(selector), selector).toMatch(/width:\s*100%/);
    }
  });

  it('lets a long label wrap instead of widening the screen, and hides a closed year without removing it from the page', () => {
    expect(rule('.cl-index__link')).toMatch(/overflow-wrap:\s*(anywhere|break-word)/);
    expect(rule('.cl-index__months[hidden]')).toMatch(/display:\s*none/);
  });

  it('marks an open year by more than colour: a turning chevron beside the year', () => {
    expect(rule('.cl-index__toggle::after')).toMatch(/content:/);
    expect(rule('.cl-index__toggle[aria-expanded="true"]::after')).toMatch(/transform:\s*rotate/);
  });

  it('is styled with the app\'s tokens only, no colour of its own', () => {
    const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.includes('.cl-index')).map((m) => m[2]).join('\n');
    expect(own.length).toBeGreaterThan(0);
    expect(own).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });
});

