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
