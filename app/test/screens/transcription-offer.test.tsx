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
  it('offers it after sign-in, says what it is for and how big it is, and starts nothing by itself', async () => {
    const s = await setup();
    expect(await screen.findByText(/transcribe on this phone/i)).toBeInTheDocument();
    expect(screen.getByText(/about 147 MB/i)).toBeInTheDocument();
    expect(screen.getByText(/wi-fi/i)).toBeInTheDocument();
    expect(s.engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
  });

  it('downloads only when the owner taps Download, and is gone for good after that', async () => {
    const s = await setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await waitFor(() => expect(s.engine.calls.filter((c) => c.kind === 'download').map((c) => c.id)).toEqual(['detect-tiny', 'sv-kb-base', 'en-base']));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
    expect(s.offer.seen()).toBe(true);
  });

  it('goes away on "Not now", downloads nothing, and does not come back', async () => {
    const storage = mem();
    const s = await setup({}, storage);
    await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
    expect(s.engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
    expect(createOfferFlag(storage).seen()).toBe(true); // remembered
    s.view.unmount();
    render(<TranscriptionOffer manager={s.manager} settings={s.settings} offer={createOfferFlag(storage)} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
  });

  it('is not shown on a phone that cannot run it, when the models are there, or when the owner chose the cloud only', async () => {
    await setup({ supported: false });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
  });

  it('stays quiet once everything is downloaded', async () => {
    await setup({ ready: ['detect-tiny', 'sv-kb-base', 'en-base'] });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
  });

  it('stays quiet when the owner chose the cloud only', async () => {
    const engine = createFakeDownloadEngine();
    const settings = createSettingsStore(mem());
    settings.set({ localTranscription: 'cloud-only' });
    const manager = createModelManager({ engine, settings });
    render(<TranscriptionOffer manager={manager} settings={settings} offer={createOfferFlag(mem())} />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/transcribe on this phone/i)).toBeNull();
  });

  it('has no axe violations and named buttons', async () => {
    const s = await setup();
    await screen.findByText(/transcribe on this phone/i);
    expect((await axe(s.view.container)).violations).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
  });
});
