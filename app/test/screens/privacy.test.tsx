import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Privacy } from '../../src/screens/Privacy';

const info = {
  providers: [
    { role: 'JOURNAL_STORAGE', provider: 'Google Drive and Google Docs', receives: 'Approved entry text', purpose: 'Keeping your journal', retention: 'Kept in your Drive until you delete it.' },
    { role: 'TRANSCRIPTION', provider: 'Not chosen yet', receives: 'Recordings', purpose: 'Turning speech into text', retention: 'Not yet assessed.' },
  ],
};

describe('Privacy screen (FR-045)', () => {
  it('shows each provider, what it receives, why, and retention as reported', async () => {
    render(<Privacy api={{ privacy: vi.fn(async () => info) }} />);
    expect(await screen.findByRole('heading', { name: /privacy/i })).toBeInTheDocument();
    expect(await screen.findByText('Google Drive and Google Docs')).toBeInTheDocument();
    expect(screen.getByText('Approved entry text')).toBeInTheDocument();
    expect(screen.getByText('Turning speech into text')).toBeInTheDocument();
    expect(screen.getByText('Not yet assessed.')).toBeInTheDocument();
  });

  it('folds each provider under its name so Settings fits on one screen', async () => {
    const { container } = render(<Privacy api={{ privacy: vi.fn(async () => info) }} />);
    await screen.findByText('Google Drive and Google Docs');
    const items = container.querySelectorAll('details');
    expect(items).toHaveLength(2);
    expect(items[0]!.querySelector('summary')).toHaveTextContent('Google Drive and Google Docs');
    expect(items[0]).not.toHaveAttribute('open');
  });

  it('says so plainly if the information cannot be loaded', async () => {
    render(<Privacy api={{ privacy: vi.fn(async () => Promise.reject(new Error('x'))) }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load the privacy information/i);
  });
});
