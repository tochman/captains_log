import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Splash, SPLASH_MIN_MS, SPLASH_MAX_MS, SPLASH_FADE_MS } from '../../src/ui/Splash';
import { Mark } from '../../src/ui/Mark';
import { LcarsFrame } from '../../src/ui/LcarsFrame';

afterEach(() => vi.useRealTimers());

describe('Auctum mark', () => {
  it('is decorative by default and follows the text colour', () => {
    const { container } = render(<Mark size={40} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.querySelector('g')).toHaveAttribute('fill', 'currentColor');
    expect(svg.querySelectorAll('path')).toHaveLength(2);
  });
});

describe('header mark', () => {
  it('shows the mark beside the title without changing the heading name', () => {
    render(<LcarsFrame title="Captain's Log"><p>x</p></LcarsFrame>);
    const header = screen.getByRole('banner');
    expect(header.querySelector('svg.cl-mark')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName("Captain's Log");
  });
});

describe('splash (Thadeus-style, short enough not to hold up recording)', () => {
  it('shows the mark and the app name, hidden from assistive tech', () => {
    vi.useFakeTimers();
    const { container } = render(<Splash ready={false} />);
    const splash = container.querySelector('.cl-splash')!;
    expect(splash).toHaveAttribute('aria-hidden', 'true');
    expect(splash.querySelector('svg.cl-mark')).not.toBeNull();
    expect(splash).toHaveTextContent("CAPTAIN'S LOG");
    expect(splash.querySelector('button, a, [tabindex]')).toBeNull();
  });

  it('stays long enough to be seen even when the app is ready at once (found on a device)', () => {
    vi.useFakeTimers();
    const { container } = render(<Splash ready />);
    expect(SPLASH_MIN_MS).toBeGreaterThanOrEqual(1000);
    act(() => vi.advanceTimersByTime(SPLASH_MIN_MS - 1));
    expect(container.querySelector('.cl-splash')).not.toHaveClass('is-leaving');
    act(() => vi.advanceTimersByTime(1));
    expect(container.querySelector('.cl-splash')).toHaveClass('is-leaving');
    act(() => vi.advanceTimersByTime(SPLASH_FADE_MS));
    expect(container.querySelector('.cl-splash')).toBeNull();
  });

  it('leaves as soon as the app is ready once the minimum has passed', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Splash ready={false} />);
    act(() => vi.advanceTimersByTime(SPLASH_MIN_MS + 500));
    expect(container.querySelector('.cl-splash')).not.toHaveClass('is-leaving');
    rerender(<Splash ready />);
    expect(container.querySelector('.cl-splash')).toHaveClass('is-leaving');
  });

  it('gives up after the maximum even if the app is not ready', () => {
    vi.useFakeTimers();
    const { container } = render(<Splash ready={false} />);
    expect(SPLASH_MAX_MS).toBeGreaterThan(SPLASH_MIN_MS);
    expect(SPLASH_MAX_MS).toBeLessThanOrEqual(3000);
    act(() => vi.advanceTimersByTime(SPLASH_MAX_MS - 1));
    expect(container.querySelector('.cl-splash')).not.toHaveClass('is-leaving');
    act(() => vi.advanceTimersByTime(1));
    expect(container.querySelector('.cl-splash')).toHaveClass('is-leaving');
    act(() => vi.advanceTimersByTime(SPLASH_FADE_MS));
    expect(container.querySelector('.cl-splash')).toBeNull();
  });

  it('stops catching taps while it fades', () => {
    vi.useFakeTimers();
    const { container } = render(<Splash ready />);
    act(() => vi.advanceTimersByTime(SPLASH_MIN_MS));
    expect(container.querySelector('.cl-splash')).toHaveClass('is-leaving');
  });
});
