import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { SettingsSoftware } from '../../src/screens/SettingsSoftware';
import { parseSoftwareInfo } from '../../src/software/reader';
import { sampleBom } from '../helpers/sample-bom';

const SHA = '0123456789abcdef'.repeat(4);
const info = parseSoftwareInfo(sampleBom())!;

function setup(over: { read?: () => Promise<typeof info | null>; checksum?: () => Promise<string | null>; copy?: (t: string) => Promise<void> } = {}) {
  const read = vi.fn(over.read ?? (async () => info));
  const checksum = vi.fn(over.checksum ?? (async () => SHA));
  const copy = vi.fn(over.copy ?? (async () => {}));
  const view = render(<SettingsSoftware read={read} checksum={checksum} copy={copy} />);
  return { read, checksum, copy, view };
}
const row = (name: string) => screen.getByText(name, { selector: 'strong' }).closest('li')!;
const open = async () => userEvent.click(screen.getByRole('button', { name: 'Show software information' }));

afterEach(() => vi.restoreAllMocks());

describe('Settings > Software information (spec 008 US2; FR-S10 to FR-S15)', () => {
  it('is quiet until it is opened, and reads and works out nothing before then', () => {
    const s = setup();
    expect(screen.getByRole('heading', { name: 'Software information' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show software information' })).toHaveAttribute('aria-expanded', 'false');
    expect(s.read).not.toHaveBeenCalled();
    expect(s.checksum).not.toHaveBeenCalled();
  });

  it('shows the version, the version code, the build time in UTC, the source revision and the checksum of the installed app', async () => {
    setup();
    await open();
    expect(screen.getByRole('button', { name: 'Hide software information' })).toHaveAttribute('aria-expanded', 'true');
    const dl = await screen.findByRole('group', { name: 'Build' });
    expect(within(dl).getByText('0.0.3-test')).toBeInTheDocument();
    expect(within(dl).getByText('8')).toBeInTheDocument();
    expect(within(dl).getByText('2026-12-12 20:30:15 UTC')).toBeInTheDocument();
    expect(within(dl).getByText('a'.repeat(40))).toBeInTheDocument();
    expect(await within(dl).findByText(SHA)).toBeInTheDocument();
    expect(within(dl).getByText(/the release key/i)).toBeInTheDocument();
    expect(within(dl).getByText(/clean/i)).toBeInTheDocument();
  });

  it('shows what the build said about itself, such as why a revision is unknown', async () => {
    setup({ read: async () => parseSoftwareInfo(sampleBom({ notes: 'the source revision is unknown (no readable source history)' }))! });
    await open();
    expect(await screen.findByText(/revision is unknown \(no readable source history\)/i)).toBeInTheDocument();
  });

  it('says in words when the source had uncommitted changes, or no history', async () => {
    const dirty = parseSoftwareInfo(sampleBom({ treeClean: 'false' }))!;
    const { view } = setup({ read: async () => dirty });
    await open();
    expect(await screen.findByText(/uncommitted changes/i)).toBeInTheDocument();
    view.unmount();
    setup({ read: async () => parseSoftwareInfo(sampleBom({ treeClean: null }))! });
    await open();
    expect(await screen.findByText(/not known/i)).toBeInTheDocument();
  });

  it('lists the components grouped, each with name, version, identifier and licence, and "unknown" where there is none', async () => {
    setup();
    await open();
    for (const title of ['Android libraries', 'Web libraries', 'Speech engine', 'Fonts', 'Downloadable speech models']) {
      expect(await screen.findByRole('heading', { name: new RegExp(title) })).toBeInTheDocument();
    }
    const react = row('react');
    expect(within(react).getByText('pkg:npm/react@19.3.1')).toBeInTheDocument();
    expect(within(react).getByText(/MIT/)).toBeInTheDocument();
    expect(within(row('odd')).getByText(/unknown/)).toBeInTheDocument();
    expect(within(row('@capacitor/app')).getByText(/also in web/i)).toBeInTheDocument();
    expect(within(row('KBLab/kb-whisper-base/ggml-model-q5_0.bin')).getByText(/not installed with the app/i)).toBeInTheDocument();
  });

  it('keeps a long list scrollable, and reachable from the keyboard', async () => {
    setup();
    await open();
    const regions = await screen.findAllByRole('region', { name: /components/i });
    expect(regions.length).toBeGreaterThan(0);
    for (const r of regions) expect(r).toHaveAttribute('tabindex', '0');
  });

  it('works out the checksum only now, says so while it does, and says plainly when it cannot', async () => {
    let finish!: (v: string | null) => void;
    const slow = new Promise<string | null>((r) => (finish = r));
    const s = setup({ checksum: () => slow });
    await open();
    expect(await screen.findByText(/working it out/i)).toBeInTheDocument();
    expect(s.checksum).toHaveBeenCalledTimes(1);
    finish(null);
    expect(await screen.findByText(/could not be worked out on this device/i)).toBeInTheDocument();
    expect(screen.getByText('0.0.3-test')).toBeInTheDocument(); // the rest is still shown
  });

  it('says plainly, and shows no values, for a build without a bill of materials', async () => {
    setup({ read: async () => null });
    await open();
    expect(await screen.findByText(/not available for this build/i)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Build' })).toBeNull();
    expect(screen.queryByText(/MIT/)).toBeNull();
  });

  it('can be closed again, and reads once however often it is opened', async () => {
    const s = setup();
    await open();
    await screen.findByRole('group', { name: 'Build' });
    await userEvent.click(screen.getByRole('button', { name: 'Hide software information' }));
    expect(screen.queryByRole('group', { name: 'Build' })).toBeNull();
    await open();
    await screen.findByRole('group', { name: 'Build' });
    expect(s.read).toHaveBeenCalledTimes(1);
    expect(s.checksum).toHaveBeenCalledTimes(1);
  });

  it('copies the checksum and the revision, and says so, or says it could not', async () => {
    const s = setup();
    await open();
    await userEvent.click(await screen.findByRole('button', { name: 'Copy checksum' }));
    expect(s.copy).toHaveBeenCalledWith(SHA);
    expect(await screen.findByRole('status')).toHaveTextContent(/copied/i);
    await userEvent.click(screen.getByRole('button', { name: 'Copy revision' }));
    expect(s.copy).toHaveBeenLastCalledWith('a'.repeat(40));
    s.copy.mockRejectedValueOnce(new Error('denied'));
    await userEvent.click(screen.getByRole('button', { name: 'Copy revision' }));
    expect(await screen.findByText(/could not copy/i)).toBeInTheDocument();
  });

  it('offers no copy of a checksum that does not exist', async () => {
    setup({ checksum: async () => null });
    await open();
    await screen.findByText(/could not be worked out/i);
    expect(screen.queryByRole('button', { name: 'Copy checksum' })).toBeNull();
  });

  it('sends nothing and logs nothing: no fetch, and no console output with the inventory or the checksum', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    setup();
    await open();
    await screen.findByText(SHA);
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const c of [log, warn, error]) expect(c).not.toHaveBeenCalled();
  });

  it('has no axe violations in any state, every control named, and no pixel font sizes that would ignore the system text size', async () => {
    const { view } = setup();
    expect((await axe(view.container)).violations).toEqual([]);
    await open();
    await screen.findByText(SHA);
    expect((await axe(view.container)).violations).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
    expect(view.container.querySelectorAll('[style*="font-size"]')).toHaveLength(0);
    await waitFor(() => expect(screen.queryByText(/working it out/i)).toBeNull());
  });

  it('has no axe violations when there is nothing to show', async () => {
    const { view } = setup({ read: async () => null });
    await open();
    await screen.findByText(/not available/i);
    expect((await axe(view.container)).violations).toEqual([]);
  });
});
