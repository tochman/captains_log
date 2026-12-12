import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';

const screens = { record: () => <p>record screen</p>, journal: () => <p>journal screen</p>, settings: () => <p>settings screen</p> };

describe('App shell', () => {
  it('shows the LCARS header and the record screen first', () => {
    render(<App screens={screens} />);
    expect(screen.getByRole('heading', { level: 1, name: "Captain's Log" })).toBeInTheDocument();
    expect(screen.getByText('record screen')).toBeInTheDocument();
  });

  it('navigates between Record, Journal and Settings and marks the current one (UI drafts)', async () => {
    render(<App screens={screens} />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Record', 'Journal', 'Settings']);
    await userEvent.click(screen.getByRole('button', { name: 'Journal' }));
    expect(screen.getByText('journal screen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Journal' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText('settings screen')).toBeInTheDocument();
  });

  it('gives every navigation item a decorative icon', () => {
    render(<App screens={screens} />);
    for (const b of within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('button')) {
      expect(b.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('counts entries needing attention on Journal, never their content', () => {
    render(<App screens={screens} attention={2} />);
    expect(screen.getByRole('button', { name: 'Journal, 2 need attention' })).toBeInTheDocument();
  });

  it('shows the owner name in the header when Google gave one, and the subtitle otherwise', () => {
    const { rerender } = render(<App screens={screens} owner="Fictional Owner" />);
    expect(within(screen.getByRole('banner')).getByText('Fictional Owner')).toBeInTheDocument();
    rerender(<App screens={screens} owner={null} />);
    expect(within(screen.getByRole('banner')).queryByText('Fictional Owner')).toBeNull();
    expect(within(screen.getByRole('banner')).getByText('Personal journal · Voice first')).toBeInTheDocument();
  });

  it('gives the owner name a line of its own under the title, where the subtitle sits without one (owner, 2026-12-12)', () => {
    const long = 'Fictional Owner With A Very Long Surname Indeed';
    const { rerender } = render(<App screens={screens} owner={long} />);
    const header = screen.getByRole('banner');
    const owner = header.querySelector('.cl-header__owner')!;
    expect(owner.parentElement).toBe(header);
    expect(header.querySelector('.cl-header__titles')).not.toContainElement(owner as HTMLElement);
    expect(header.querySelector('.cl-header__subtitle')).toBeNull();
    expect(within(owner as HTMLElement).getByText(long)).toHaveAttribute('title', long); // the full name when it is cut short
    rerender(<App screens={screens} owner={null} />);
    const subtitle = header.querySelector('.cl-header__subtitle')!;
    expect(subtitle.parentElement).toBe(header);
    expect(subtitle).toHaveTextContent('Personal journal · Voice first');
  });

  it('marks Google Docs with a green badge beside the owner name only while connected', () => {
    const header = () => screen.getByRole('banner');
    const { rerender } = render(
      <App screens={screens} owner="Fictional Owner" googleStatus="CONNECTED" />,
    );
    const badge = within(header()).getByRole('img', { name: 'Google Docs connected' });
    expect(badge).toHaveClass('cl-header__google');
    expect(badge.closest('.cl-header__owner')).toHaveTextContent('Fictional Owner');
    rerender(<App screens={screens} owner="Fictional Owner" googleStatus="REVOKED" />);
    expect(within(header()).queryByRole('img', { name: 'Google Docs connected' })).toBeNull();
    rerender(<App screens={screens} owner={null} googleStatus="CONNECTED" />);
    expect(within(header()).queryByRole('img', { name: 'Google Docs connected' })).toBeNull();
  });
});

describe('app notices (found on a device, 2026-12-11)', () => {
  it('renders account notices inside the framed main area, above the screen', () => {
    const Screen = () => <p>screen body</p>;
    render(<App notice={<p role="alert">Google is not connected</p>} screens={{ record: Screen, journal: Screen, settings: Screen }} />);
    const main = screen.getByRole('main');
    expect(main).toContainElement(screen.getByRole('alert'));
    expect(main.textContent!.indexOf('Google is not connected')).toBeLessThan(main.textContent!.indexOf('screen body'));
  });
});

describe('Google notice on Settings', () => {
  it('marks the current screen on the shell, so the one-line Google notice can be hidden where its action already is', async () => {
    const Screen = () => <p>screen body</p>;
    const { container } = render(<App screens={{ record: Screen, journal: Screen, settings: Screen }} />);
    const shell = container.querySelector('.cl-shell')!;
    expect(shell).toHaveAttribute('data-screen', 'record');
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(shell).toHaveAttribute('data-screen', 'settings');
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    expect(readFileSync(join(__dirname, '../src/ui/app.css'), 'utf8')).toMatch(/\.cl-shell\[data-screen='settings'\] \.cl-notice\s*\{\s*display: none/);
  });
});

describe('display typeface', () => {
  it('bundles Antonio, the condensed Thadeus display face, with the app (no network font)', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const src = readFileSync(join(__dirname, '../src/App.tsx'), 'utf8');
    expect(src).toMatch(/import '@fontsource\/antonio\/(600|700)\.css'/);
  });

  describe('leaving the Record screen (FR-008, FR-010, FR-012; assessment finding)', () => {
    it('keeps the Record screen and its state while another screen is shown, so a recording is never orphaned', async () => {
      let mounts = 0;
      function Record() {
        const [taps, setTaps] = useState(0);
        useState(() => void mounts++);
        return <button onClick={() => setTaps(taps + 1)}>taps {taps}</button>;
      }
      render(<App screens={{ ...screens, record: Record }} />);
      await userEvent.click(screen.getByRole('button', { name: 'taps 0' }));
      await userEvent.click(screen.getByRole('button', { name: 'Journal' }));
      expect(screen.getByText('journal screen')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /taps/ })).toBeNull(); // hidden from the page and from assistive tech
      await userEvent.click(screen.getByRole('button', { name: 'Record' }));
      expect(screen.getByRole('button', { name: 'taps 1' })).toBeInTheDocument();
      expect(mounts).toBe(1);
    });

    it('still builds Journal and Settings afresh on every visit, so their lists reload', async () => {
      let journalMounts = 0;
      function Journal() {
        useState(() => void journalMounts++);
        return <p>journal screen</p>;
      }
      render(<App screens={{ ...screens, journal: Journal }} />);
      for (let visit = 1; visit <= 2; visit++) {
        await userEvent.click(screen.getByRole('button', { name: 'Journal' }));
        await userEvent.click(screen.getByRole('button', { name: 'Record' }));
        expect(journalMounts).toBe(visit);
      }
    });

    it('does not leave the Record screen in the layout while it is hidden', async () => {
      const { container } = render(<App screens={screens} />);
      await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
      const slot = container.querySelector('.cl-slot')!;
      expect(slot).toHaveAttribute('hidden');
    });
  });
});
