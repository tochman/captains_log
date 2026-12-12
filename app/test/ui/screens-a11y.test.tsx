import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { axe } from 'vitest-axe';
import type { ComponentType } from 'react';
import { App } from '../../src/App';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { Pending } from '../../src/screens/Pending';
import { Flags } from '../../src/screens/Flags';
import { AuthGate, AccountScreen } from '../../src/screens/SignIn';
import { ApiError } from '../../src/api/client';

const css = ['tokens.css', 'app.css']
  .map((f) => readFileSync(join(__dirname, '../../src/ui', f), 'utf8'))
  .join('\n');
const token = (name: string) => css.match(new RegExp(`--cl-${name}:\\s*(#[0-9a-f]{6})`, 'i'))![1]!;
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const noop = vi.fn(async () => {});
const flag = {
  documentId: 'd1',
  flaggedAt: '2026-12-11T10:00:00.000Z',
  modifiedTime: null,
  modifiedByOwner: false,
  historyMayBeIncomplete: true as const,
};
const pendingItem = {
  id: '11111111-1111-4111-8111-111111111111',
  stage: 'SAVE_NEEDS_ACTION',
  lastFailure: 'RETRIES_EXHAUSTED',
  action: 'RETRY',
  createdAt: '2026-12-11T10:00:00.000Z',
  remindDue: null,
  remindAt: '2027-01-03T10:00:00.000Z',
  noticeAt: '2027-01-10T10:00:00.000Z',
  deleteAt: '2027-01-17T10:00:00.000Z',
};
const recorder = { start: noop, stop: noop, state: () => 'idle' as const, on: () => {} };

const SCREENS: Record<string, ComponentType> = {
  record: () => <JournalFlow api={{} as never} recorder={recorder as never} local={{} as never} />,
  journal: () => (
    <>
      <Pending
        api={
          {
            listItems: async () => [pendingItem],
            retry: noop,
            discardPreview: noop,
            discard: noop,
          } as never
        }
        onOpen={() => {}}
        localCount={1}
        uploadLocal={noop}
        syncReminders={async () => ({ enabled: false })}
      >
        <Flags api={{ flags: async () => [flag], acknowledgeFlag: async () => undefined }} onChange={() => {}} />
      </Pending>
    </>
  ),
  account: () => (
    <AccountScreen account={{ refresh: noop, signOut: noop, disconnectGoogle: noop, attentionCount: 1, notice: null, name: null, googleStatus: 'CONNECTED', connectGoogle: noop }} />
  ),
  signin: () => (
    <AuthGate
      api={
        {
          me: async () =>
            Promise.reject(new ApiError('UNAUTHENTICATED', 'SIGN_IN', 401, 'Sign in.')),
        } as never
      }
      baseUrl="https://x.test"
      openBrowser={noop}
      onAppLink={() => () => {}}
    >
      {() => null}
    </AuthGate>
  ),
};

describe('screens: accessibility (FR-048, SC-008)', () => {
  it.each(Object.keys(SCREENS))('%s has no axe violations inside the app shell', async (name) => {
    const Screen = SCREENS[name]!;
    // Sign-in sits outside the app (AuthGate wraps it) and brings its own shell.
    const { container } = render(
      name === 'signin' ? <Screen /> : <App attention={2} screens={{ record: Screen, journal: Screen, settings: Screen }} />,
    );
    await screen.findAllByRole('heading');
    // jsdom has no layout, so axe cannot compute colour contrast; that is checked from the tokens below.
    const r = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual(
      [],
    );
  });

  it.each([
    ['text', 'canvas'],
    ['text', 'panel'],
    ['text', 'panel-raised'],
    ['text', 'frame-dim'], // current nav item
    ['text-muted', 'canvas'],
    ['text-muted', 'panel'],
    ['text-muted', 'panel-raised'],
    ['canvas', 'accent'], // primary button
    ['canvas', 'segment'], // badge, active record, uncertain marks
    ['ok', 'panel'],
    ['warn', 'panel'],
    ['error', 'panel'],
  ])('%s on %s meets WCAG AA for normal text (4.5:1)', (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('focus is always visible and motion is switched off under prefers-reduced-motion', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*3px solid/);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(reduced).toMatch(/transition-duration:\s*0\.01ms !important/);
  });

  it('nothing is wider than the narrowest supported phone (320 px)', () => {
    const widths = [...css.matchAll(/(?:^|[\s;{])(?:min-)?width:\s*(\d+)px/g)].map((m) =>
      Number(m[1]),
    );
    expect(widths.every((w) => w <= 320)).toBe(true);
    expect(css).toMatch(/\.cl-main\s*\{[^}]*min-width:\s*0/);
  });

  it('breaks long unbroken text (URLs, odd transcriptions) inside the frame instead of widening it', () => {
    // Found on a tablet (2026-12-12): a transcript with no spaces pushed the review screen sideways.
    expect(css).toMatch(/\.cl-main\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.cl-main\s*\{[^}]*overflow-x:\s*hidden/);
  });
});

describe('LCARS frame (FR-047, EPIC-06)', () => {
  it('frames every screen with a decorative segmented rail and elbow, hidden from assistive tech', () => {
    const { container } = render(
      <App screens={{ record: () => <p>r</p>, journal: () => null, settings: () => null }} />,
    );
    const rail = container.querySelector('.cl-frame__rail');
    expect(rail).not.toBeNull();
    expect(rail).toHaveAttribute('aria-hidden', 'true');
    expect(rail!.querySelectorAll('.cl-frame__segment').length).toBeGreaterThanOrEqual(3);
    expect(rail!.querySelector('.cl-frame__segment--accent')).not.toBeNull();
    expect(container.querySelector('.cl-header__cap')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('main')).toHaveTextContent('r');
  });
});

describe('safe areas on Android 15 edge-to-edge (found on a device, 2026-12-11)', () => {
  // Capacitor 8 injects --safe-area-inset-* because older Android WebViews report env() as 0.
  const shell = css.match(/\.cl-shell\s*\{([^}]*)\}/)![1]!;
  it.each(['top', 'right', 'bottom', 'left'])('the shell pads for the %s inset from either source', (side) => {
    expect(shell).toContain(`env(safe-area-inset-${side}`);
    expect(shell).toContain(`var(--safe-area-inset-${side}`);
  });
});

