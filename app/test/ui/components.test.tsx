import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { axe } from 'vitest-axe';
import { Panel } from '../../src/ui/Panel';
import { Button } from '../../src/ui/Button';
import { StatusBadge } from '../../src/ui/StatusBadge';

const css = readFileSync(resolve(__dirname, '../../src/ui/tokens.css'), 'utf8');

describe('LCARS base components', () => {
  it('Panel is a labelled region', async () => {
    const { container } = render(<Panel title="Transcript review"><p>Body</p></Panel>);
    expect(screen.getByRole('region', { name: 'Transcript review' })).toBeInTheDocument();
    expect((await axe(container)).violations).toEqual([]);
  });

  it('Button is a real button with the LCARS class and forwards props', async () => {
    const { container } = render(<Button variant="primary" disabled>Approve &amp; save</Button>);
    const b = screen.getByRole('button', { name: 'Approve & save' });
    expect(b).toBeDisabled();
    expect(b.className).toContain('lcars-button--primary');
    expect((await axe(container)).violations).toEqual([]);
  });

  it('StatusBadge never relies on colour alone', () => {
    render(<StatusBadge state="saving" label="Saving" />);
    const s = screen.getByRole('status');
    expect(s).toHaveTextContent('Saving');
    expect(s.querySelector('[aria-hidden="true"]')?.textContent).not.toBe('');
    expect(s.dataset.state).toBe('saving');
  });

  it('tokens define touch targets, focus, the Thadeus palette and reduced motion', () => {
    expect(css).toMatch(/--cl-canvas:\s*#0b0f14/);
    expect(css).toMatch(/\.lcars-button\s*{[^}]*min-height:\s*48px/);
    expect(css).toMatch(/:focus-visible\s*{[^}]*outline/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
