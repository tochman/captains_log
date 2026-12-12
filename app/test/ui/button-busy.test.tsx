import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from '../../src/ui/Button';

// Owner feedback (2026-12-12): after a tap nothing showed that the app was working, which was
// confusing. A button whose action is still running shows it, and cannot be tapped again.
function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Button while its action runs', () => {
  it('shows a busy indicator, is disabled and marked aria-busy until the action finishes', async () => {
    const d = deferred();
    render(<Button onClick={() => d.promise}>Connect Google</Button>);
    const button = screen.getByRole('button', { name: 'Connect Google' });
    await userEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('.lcars-button__spinner')).not.toBeNull();
    await act(async () => d.resolve());
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy');
    expect(button.querySelector('.lcars-button__spinner')).toBeNull();
  });

  it('keeps its accessible name while busy, so a screen reader still says what it is', async () => {
    const d = deferred();
    render(<Button onClick={() => d.promise}>Retry</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute('aria-busy', 'true');
    await act(async () => d.resolve());
  });

  it('runs the action once however often it is tapped while busy', async () => {
    const d = deferred();
    const action = vi.fn(() => d.promise);
    render(<Button onClick={action}>Sign out</Button>);
    const button = screen.getByRole('button', { name: 'Sign out' });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve());
  });

  it('is usable again after the action fails', async () => {
    const d = deferred();
    render(<Button onClick={() => d.promise.catch(() => {})}>Retry</Button>);
    const button = screen.getByRole('button', { name: 'Retry' });
    await userEvent.click(button);
    await act(async () => d.reject(new Error('offline')));
    expect(button).toBeEnabled();
  });

  it('does not show busy for an action that finishes at once (no promise)', async () => {
    const action = vi.fn();
    render(<Button onClick={action}>Keep it</Button>);
    const button = screen.getByRole('button', { name: 'Keep it' });
    await userEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-busy');
  });

  it('does not update after it is gone (the action navigated away)', async () => {
    const d = deferred();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<Button onClick={() => d.promise}>Delete permanently</Button>);
    await userEvent.click(screen.getByRole('button'));
    unmount();
    await act(async () => d.resolve());
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('keeps the busy indicator still when reduced motion is asked for', () => {
    const css = readFileSync(resolve(__dirname, '../../src/ui/app.css'), 'utf8');
    expect(css).toMatch(/\.lcars-button__spinner\s*\{[^}]*animation:\s*cl-spin/);
    // The global rule in tokens.css stops every animation, the spinner included: it stays a still ring.
    const tokens = readFileSync(resolve(__dirname, '../../src/ui/tokens.css'), 'utf8');
    expect(tokens).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\*, \*::before, \*::after \{\s*animation-duration/);
  });
});
