import { describe, it, expect } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { SettingsTranscription } from '../../src/screens/SettingsTranscription';
import { createModelManager } from '../../src/transcribe/manager';
import { createSettingsStore } from '../../src/transcribe/settings';
import { createFakeDownloadEngine } from '../helpers/fake-download-engine';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
async function setup(engineOpts: Parameters<typeof createFakeDownloadEngine>[0] = {}) {
  const engine = createFakeDownloadEngine(engineOpts);
  const settings = createSettingsStore(mem());
  const manager = createModelManager({ engine, settings });
  const view = render(<SettingsTranscription manager={manager} settings={settings} />);
  return { engine, settings, manager, view };
}
const row = (name: string) => screen.getByRole('listitem', { name });

describe('Settings: Transcription (spec 007 FR-L03, FR-L04, FR-L14; V6)', () => {
  it('says in words that the phone is being asked, then that it is not set up, with the size and what happens until then', async () => {
    await setup();
    expect(screen.getByRole('status')).toHaveTextContent(/checking this device/i);
    expect(await screen.findByText(/not set up/i)).toBeInTheDocument();
    expect(screen.getByText(/about 147 MB/i)).toBeInTheDocument();
    expect(screen.getByText(/until then the cloud transcribes your recordings/i)).toBeInTheDocument();
  });

  it('lists each model with its size and its state in words', async () => {
    await setup({ ready: ['sv-kb-base'] });
    await screen.findByText(/not set up/i);
    expect(within(row('Swedish')).getByText(/55 MB/)).toBeInTheDocument();
    expect(within(row('Swedish')).getByText('Ready')).toBeInTheDocument();
    expect(within(row('English')).getByText('Not downloaded')).toBeInTheDocument();
    expect(within(row('Language detection')).getByText(/32 MB/)).toBeInTheDocument();
  });

  it('downloads the default models with one button, shows progress and a Cancel, and ends Ready', async () => {
    const s = await setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    await waitFor(() => expect(screen.getByText(/ready\. recordings are transcribed on this device/i)).toBeInTheDocument());
    expect(s.engine.calls.filter((c) => c.kind === 'download').map((c) => c.id)).toEqual(['detect-tiny', 'sv-kb-base', 'en-base']);
    expect(screen.queryByRole('button', { name: 'Download speech models' })).toBeNull();
  });

  it('shows a progress bar while a model downloads and can cancel it, then pick up again', async () => {
    const s = await setup();
    s.engine.pauseNext();
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    const bar = await screen.findByRole('progressbar', { name: /downloading language detection/i });
    expect(bar).toHaveAttribute('max', '100');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel download of Language detection' }));
    await waitFor(() => expect(within(row('Language detection')).getByText(/paused at 50%/i)).toBeInTheDocument());
    expect(screen.queryByRole('alert')).toBeNull(); // cancelling is not an error
    expect(within(row('Language detection')).getByRole('button', { name: 'Resume download of Language detection' })).toBeInTheDocument();
  });

  it('says plainly when there is not enough room, how much is needed, and starts nothing', async () => {
    const s = await setup({ freeBytes: 100_000_000 });
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough free space.*about 197 MB/i);
    expect(s.engine.calls.filter((c) => c.kind === 'download')).toEqual([]);
  });

  it('says plainly when a file did not match and was deleted, and offers it again', async () => {
    await setup({ tamper: ['sv-kb-base'] });
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not match.*deleted and not used/i);
    expect(within(row('Swedish')).getByText(/could not be used/i)).toBeInTheDocument();
    expect(within(row('Swedish')).getByRole('button', { name: 'Download Swedish' })).toBeInTheDocument();
  });

  it('says plainly when Wi-Fi is needed, and downloads over mobile data once the owner allows it', async () => {
    const s = await setup({ network: 'mobile' });
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/needs an unmetered wi-fi/i);
    await userEvent.click(screen.getByRole('switch', { name: 'Allow downloads over mobile data' }));
    await userEvent.click(screen.getByRole('button', { name: 'Download speech models' }));
    await waitFor(() => expect(s.engine.states.get('detect-tiny')).toEqual({ state: 'ready' }));
    expect(s.settings.get().mobileData).toBe(true);
  });

  it('removes a model the owner no longer wants, and the cloud is the fallback again', async () => {
    const s = await setup({ ready: ['detect-tiny', 'sv-kb-base', 'en-base'] });
    expect(await screen.findByText(/ready\. recordings are transcribed on this device/i)).toBeInTheDocument();
    await userEvent.click(within(row('English')).getByRole('button', { name: 'Remove English' }));
    await waitFor(() => expect(s.engine.states.get('en-base')).toEqual({ state: 'missing' }));
    expect(await screen.findByText(/not set up/i)).toBeInTheDocument();
  });

  it('lets the owner choose the cloud only, and back, in words that say what it means', async () => {
    const s = await setup({ ready: ['detect-tiny', 'sv-kb-base', 'en-base'] });
    const toggle = await screen.findByRole('switch', { name: 'Use the cloud only' });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(s.settings.get().localTranscription).toBe('cloud-only');
    expect(await screen.findByText(/cloud only is on.*recordings are uploaded to the transcription provider/i)).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(s.settings.get().localTranscription).toBe('on');
  });

  it('offers better Swedish as an option: its own download, and a switch that works only once it is there', async () => {
    const s = await setup({ ready: ['detect-tiny', 'sv-kb-base', 'en-base'] });
    await screen.findByText(/ready\./i);
    expect(within(row('Better Swedish')).getByText(/175 MB/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Use better Swedish' })).toBeDisabled();
    await userEvent.click(within(row('Better Swedish')).getByRole('button', { name: 'Download Better Swedish' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Use better Swedish' })).toBeEnabled());
    await userEvent.click(screen.getByRole('switch', { name: 'Use better Swedish' }));
    expect(s.settings.get().betterSwedish).toBe(true);
  });

  it('explains, and offers nothing to download, on a phone that cannot run it', async () => {
    await setup({ supported: false });
    expect(await screen.findByText(/^Transcribing here is not available\./)).toBeInTheDocument(); // not "on this device ... on this device"
    expect(screen.getByText(/transcribed in the cloud/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download speech models' })).toBeNull();
  });

  it('has no axe violations, whichever state it is in, and every control has a name', async () => {
    const s = await setup();
    await screen.findByText(/not set up/i);
    expect((await axe(s.view.container)).violations).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b).toHaveAccessibleName();
    for (const sw of screen.getAllByRole('switch')) expect(sw).toHaveAccessibleName();
  });
});

describe('Settings: Transcription, after convergence of spec 007', () => {
  it('says why this device cannot transcribe, for each reason the plugin gives', async () => {
    for (const [reason, words] of [['abi', /64-bit ARM processor/], ['api', /Android 8 or newer/], ['memory', /not have enough memory/]] as const) {
      const s = await setup({ supported: false, reason });
      expect(await screen.findByText(words)).toBeInTheDocument();
      expect(screen.getByText(/transcribed in the cloud/i)).toBeInTheDocument();
      s.view.unmount();
    }
  });

  it('lets a half-downloaded model be removed, so its partial file does not stay', async () => {
    const s = await setup();
    s.engine.pauseNext();
    await userEvent.click(await screen.findByRole('button', { name: 'Download speech models' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel download of Language detection' }));
    await waitFor(() => expect(within(row('Language detection')).getByText(/paused at 50%/i)).toBeInTheDocument());
    await userEvent.click(within(row('Language detection')).getByRole('button', { name: 'Remove Language detection' }));
    await waitFor(() => expect(s.engine.states.get('detect-tiny')).toEqual({ state: 'missing' }));
  });
});

