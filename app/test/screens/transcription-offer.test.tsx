import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { TranscriptionOffer } from '../../src/screens/TranscriptionOffer';
import { createOfferFlag } from '../../src/transcribe/offer';
import { createModelManager } from '../../src/transcribe/manager';
import { createSettingsStore } from '../../src/transcribe/settings';
import { createFakeDownloadEngine } from '../helpers/fake-download-engine';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
async function setup(engineOpts: Parameters<typeof createFakeDownloadEngine>[0] = {}, storage = mem()) {
  const engine = createFakeDownloadEngine(engineOpts);
  const settings = createSettingsStore(mem());
  const manager = createModelManager({ engine, settings });
  const offer = createOfferFlag(storage);
  const view = render(<TranscriptionOffer manager={manager} settings={settings} offer={offer} />);
  return { engine, settings, manager, offer, storage, view };
}

describe('the one-time offer to download the speech models (spec 007 FR-L03)', () => {
  it('does not promise that the audio never leaves the device: the cloud is the fallback (FR-L07, FR-L13; spec 007 convergence)', async () => {
    await setup();
    const text = (await screen.findByLabelText('Transcribe on this device')).textContent ?? '';
    expect(text).not.toMatch(/never leaves/i);
    expect(text).toMatch(/normally stays on your device/i);
  });

  it('offers it after sign-in, says what it is for and how big it is, and starts nothing by itself', async () => {
    const s = await setup();
    expect(await screen.findByText(/transcribe on this device/i)).toBeInTheDocument();
    expect(screen.getByText(/about 147 MB/i)).toBeInTheDocument();
    expect(screen.getByText(/wi-fi/i)).toBeInTheDocument();
    expect(s.engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
  });

  it('downloads only when the owner taps Download, and is gone for good after that', async () => {
    const s = await setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await waitFor(() => expect(s.engine.calls.filter((c) => c.kind === 'download').map((c) => c.id)).toEqual(['detect-tiny', 'sv-kb-base', 'en-base']));
    await waitFor(() => expect(screen.queryByText(/transcribe on this device/i)).toBeNull()); // finished: nothing more to say
    expect(s.offer.seen()).toBe(true);
  });

  it('goes away on "Not now", downloads nothing, and does not come back', async () => {
    const storage = mem();
    const s = await setup({}, storage);
    await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/transcribe on this device/i)).toBeNull();
    expect(s.engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
    expect(createOfferFlag(storage).seen()).toBe(true); // remembered
    s.view.unmount();
    render(<TranscriptionOffer manager={s.manager} settings={s.settings} offer={createOfferFlag(storage)} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/transcribe on this device/i)).toBeNull();
  });

  it('is not shown on a phone that cannot run it, when the models are there, or when the owner chose the cloud only', async () => {
    await setup({ supported: false });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this device/i)).toBeNull();
  });

  it('stays quiet once everything is downloaded', async () => {
    await setup({ ready: ['detect-tiny', 'sv-kb-base', 'en-base'] });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this device/i)).toBeNull();
  });

  it('stays quiet when the owner chose the cloud only', async () => {
    const engine = createFakeDownloadEngine();
    const settings = createSettingsStore(mem());
    settings.set({ localTranscription: 'cloud-only' });
    const manager = createModelManager({ engine, settings });
    render(<TranscriptionOffer manager={manager} settings={settings} offer={createOfferFlag(mem())} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this device/i)).toBeNull();
  });

  it('has no axe violations and named buttons', async () => {
    const s = await setup();
    await screen.findByText(/transcribe on this device/i);
    expect((await axe(s.view.container)).violations).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
  });
});

describe('the offer stays while the download is going or has failed, so the owner is told (spec 007 FR-L04; convergence)', () => {
  it('shows what is downloading, with a progress bar and a Cancel, until the models are there', async () => {
    const s = await setup();
    s.engine.pauseNext();
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    const bar = await screen.findByRole('progressbar', { name: /downloading language detection/i });
    expect(bar).toHaveAttribute('max', '100');
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull(); // it is not an offer any more
    s.engine.resume();
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  });

  it('can cancel from there, and says it is paused rather than failed', async () => {
    const s = await setup();
    s.engine.pauseNext();
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await userEvent.click(await screen.findByRole('button', { name: /cancel download of language detection/i }));
    expect(await screen.findByText(/paused/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument();
  });

  it('says plainly why it stopped: not enough space, needs Wi-Fi, a file that did not match, with a way to try again', async () => {
    const space = await setup({ freeBytes: 100_000_000 });
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough free space.*about 197 MB/i);
    space.view.unmount();

    const wifi = await setup({ network: 'mobile' });
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/needs an unmetered wi-fi/i); // a hotspot or a metered connection counts as mobile data
    wifi.engine.setNetwork('wifi');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(wifi.engine.states.get('detect-tiny')).toEqual({ state: 'ready' }));
    wifi.view.unmount();

    await setup({ tamper: ['sv-kb-base'] });
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not match.*deleted and not used/i);
  });

  it('has no axe violations while downloading and after a failure', async () => {
    const s = await setup({ network: 'none' });
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await screen.findByRole('alert');
    expect((await axe(s.view.container)).violations).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
  });
});

