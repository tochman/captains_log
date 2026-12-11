import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';

describe('App shell', () => {
  it('shows the LCARS header and the record screen first', () => {
    render(<App screens={{ record: () => <p>record screen</p>, pending: () => <p>pending screen</p>, account: () => <p>account screen</p> }} />);
    expect(screen.getByRole('heading', { level: 1, name: "Captain's Log" })).toBeInTheDocument();
    expect(screen.getByText('record screen')).toBeInTheDocument();
  });

  it('navigates between screens with labelled buttons and marks the current one', async () => {
    render(<App screens={{ record: () => <p>record screen</p>, pending: () => <p>pending screen</p>, account: () => <p>account screen</p> }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Pending' }));
    expect(screen.getByText('pending screen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pending' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('app notices (found on a device, 2026-12-11)', () => {
  it('renders account notices inside the framed main area, above the screen', () => {
    const Screen = () => <p>screen body</p>;
    render(<App notice={<p role="alert">Google is not connected</p>} screens={{ record: Screen, pending: Screen, account: Screen }} />);
    const main = screen.getByRole('main');
    expect(main).toContainElement(screen.getByRole('alert'));
    expect(main.textContent!.indexOf('Google is not connected')).toBeLessThan(main.textContent!.indexOf('screen body'));
  });
});

