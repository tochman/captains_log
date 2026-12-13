import type { FastifyInstance } from 'fastify';

/**
 * Plain-language provider list (FR-045, US-0503/US-0505). No retention or training promise
 * appears here until the exact account settings are confirmed (CLAUDE.md §7, ADR 0001 D5).
 */
const BASE = [
  {
    role: 'SIGN_IN',
    provider: 'Google sign-in',
    receives: 'Your sign-in request. Google returns your account ID and display name.',
    purpose: 'Checking that you are the owner of this journal, and showing your name in the header.',
    retention:
      'Google keeps sign-in records under your Google account’s terms. Captain’s Log keeps your account ID, and your display name only until you sign out or the session ends.',
  },
  {
    role: 'JOURNAL_STORAGE',
    provider: 'Google Drive and Google Docs',
    receives:
      'Entries you approve, the folder and document names, and the captains-log-manifest.json file (structure only, no entries).',
    purpose: 'Keeping your journal in your own Google Drive.',
    retention: 'Kept in your Google Drive until you delete it.',
  },
  {
    role: 'SPEECH_MODELS',
    provider: 'Hugging Face (speech model downloads)',
    receives:
      'Your device’s request to download a speech model file, which shows Hugging Face your internet address and which file you asked for. No recording, text or other journal content.',
    purpose: 'Letting your device turn your speech into text by itself.',
    retention: 'Governed by Hugging Face’s own terms. Nothing from your journal is sent to it.',
  },
];

const FAKE = [
  {
    role: 'TRANSCRIPTION',
    provider: 'Offline stand-in (development only)',
    receives: 'Nothing leaves the server.',
    purpose: 'Testing the app without a real transcription service.',
    retention: 'Nothing is sent, so nothing is kept elsewhere.',
  },
  {
    role: 'COMPOSITION',
    provider: 'Offline stand-in (development only)',
    receives: 'Nothing leaves the server.',
    purpose: 'Testing the app without a real language model.',
    retention: 'Nothing is sent, so nothing is kept elsewhere.',
  },
];

const VENDOR = [
  {
    role: 'TRANSCRIPTION',
    provider: 'OpenAI (speech-to-text API)',
    receives:
      'A recording, and nothing else, only when the device cannot turn it into text itself (no speech model downloaded, a failure, or another language). In the normal case the recording stays on your device, and only the resulting text comes to the server.',
    purpose: 'Turning speech into text.',
    retention:
      'Governed by OpenAI’s API data terms and this account’s data-control settings, which are not yet confirmed. EU processing depends on an EU-region project.',
  },
  {
    role: 'COMPOSITION',
    provider: 'Anthropic (Claude API)',
    receives:
      'The transcription of each recording, with fixed editing instructions. No other journal content. If the model declines a request, the same text and instructions may be sent once to a second Claude model, and nothing else.',
    purpose: 'Lightly tidying the text in your own voice for you to review.',
    retention:
      'May be processed and stored outside the EU: Anthropic offers no EU-only option. Governed by Anthropic’s commercial terms and this account’s settings, which are not yet confirmed, and the same applies to the second model.',
  },
];

export function privacyFor(providers: 'fake' | 'vendor') {
  return { providers: [...BASE, ...(providers === 'vendor' ? VENDOR : FAKE)] };
}

export function registerPrivacyRoutes(app: FastifyInstance, providers: 'fake' | 'vendor' = 'fake') {
  const body = privacyFor(providers);
  app.get('/api/privacy', async () => body);
}
