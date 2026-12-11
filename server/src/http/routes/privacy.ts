import type { FastifyInstance } from 'fastify';

/**
 * Plain-language provider list (FR-045, US-0503/US-0505). Static on purpose: no retention or
 * training claim appears here until the exact product, plan and terms are verified (D5).
 * Update this list when T104 adds real transcription and composition adapters.
 */
export const PRIVACY = {
  providers: [
    {
      role: 'SIGN_IN',
      provider: 'Google sign-in',
      receives: 'Your Google account ID and email address.',
      purpose: 'Checking that you are the owner of this journal.',
      retention:
        'Google keeps sign-in records under your Google account’s terms. Captain’s Log keeps only your account ID.',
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
      role: 'TRANSCRIPTION',
      provider: 'Not chosen yet (decision D5)',
      receives: 'Your recordings, once a provider is chosen.',
      purpose: 'Turning speech into text.',
      retention: 'Not yet assessed. This will be filled in after the provider assessment.',
    },
    {
      role: 'COMPOSITION',
      provider: 'Not chosen yet (decision D5)',
      receives: 'The transcription of each recording, once a provider is chosen.',
      purpose: 'Lightly tidying the text in your own voice for you to review.',
      retention: 'Not yet assessed. This will be filled in after the provider assessment.',
    },
  ],
};

export function registerPrivacyRoutes(app: FastifyInstance) {
  app.get('/api/privacy', async () => PRIVACY);
}
