import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Me } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { parseAppLink } from '../auth/app-link';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

type Api = Pick<ApiClient, 'me' | 'createSession' | 'signOut' | 'startGoogleConnect' | 'disconnectGoogle'>;
export type Account = { signOut: () => void; disconnectGoogle: () => void; attentionCount: number };

const GOOGLE_MESSAGES = {
  cancelled: 'Connecting Google was cancelled.',
  error: "Google access was not granted as needed. Please allow access to files created by Captain's Log.",
  'setup-failed': 'Google is connected, but the journal folder could not be set up yet. It will be tried again automatically.',
} as const;

const message = (e: unknown) => (e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');

function GoogleBanner({ status, onConnect }: { status: Me['google']['status']; onConnect: () => void }) {
  return (
    <Panel title="Google connection">
      <p>
        {status === 'NOT_CONNECTED'
          ? 'Google is not connected yet. Connect it so entries can be saved to your journal.'
          : 'Captain’s Log no longer has access to your Google journal. Reconnect to keep saving entries.'}
      </p>
      <Button variant="primary" onClick={onConnect}>
        {status === 'NOT_CONNECTED' ? 'Connect Google' : 'Reconnect Google'}
      </Button>
    </Panel>
  );
}

/** Owner sign-in gate (US2): nothing of the journal renders until /api/me succeeds (FR-001). */
export function AuthGate({
  api,
  baseUrl,
  openBrowser,
  onAppLink,
  children,
}: {
  api: Api;
  baseUrl: string;
  openBrowser: (url: string) => Promise<void>;
  onAppLink: (cb: (url: string) => void) => () => void;
  children: (account: Account) => ReactNode;
}) {
  const [me, setMe] = useState<Me | 'signed-out' | 'loading' | 'offline'>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMe(await api.me());
    } catch (e) {
      if ((e as { code?: string }).code === 'UNAUTHENTICATED') return setMe('signed-out');
      setError(message(e));
      setMe('offline');
    }
  }, [api]);

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(message(e));
      }
    },
    [],
  );

  useEffect(() => {
    void load();
    return onAppLink((url) => {
      const link = parseAppLink(url, baseUrl);
      if (!link) return;
      void run(async () => {
        if (link.kind === 'signin') await api.createSession(link.code);
        else if (link.kind === 'signin-cancelled') return setError('Sign-in was cancelled.');
        else if (link.result !== 'connected') setError(GOOGLE_MESSAGES[link.result]);
        await load();
      });
    });
  }, [api, baseUrl, load, onAppLink, run]);

  const account: Account = {
    attentionCount: typeof me === 'object' ? me.attentionCount : 0,
    signOut: () =>
      void run(async () => {
        await api.signOut();
        setMe('signed-out');
      }),
    disconnectGoogle: () =>
      void run(async () => {
        const { revokedAtGoogle } = await api.disconnectGoogle();
        if (!revokedAtGoogle) {
          setError('Google was disconnected here, but Google could not confirm it. You can also remove access in your Google account settings.');
        }
        await load();
      }),
  };

  const alert = error && (
    <p role="alert" className="cl-error">
      {error}
    </p>
  );

  if (me === 'loading') return <p role="status">Connecting…</p>;
  if (me === 'offline') {
    return (
      <>
        {alert}
        <Button variant="primary" onClick={() => void run(load)}>
          Try again
        </Button>
      </>
    );
  }
  if (me === 'signed-out') {
    return (
      <Panel title="Sign in">
        {alert}
        <p>Captain’s Log is private. Sign in with the owner’s Google account.</p>
        <Button variant="primary" onClick={() => void run(() => openBrowser(`${baseUrl}/api/auth/signin/start`))}>
          Sign in with Google
        </Button>
      </Panel>
    );
  }
  return (
    <>
      {alert}
      {me.google.status !== 'CONNECTED' && (
        <GoogleBanner status={me.google.status} onConnect={() => void run(async () => openBrowser((await api.startGoogleConnect()).url))} />
      )}
      {children(account)}
    </>
  );
}

export function AccountScreen({ account }: { account: Account }) {
  return (
    <Panel title="Account">
      <Button onClick={account.disconnectGoogle}>Disconnect Google</Button>
      <Button onClick={account.signOut}>Sign out</Button>
    </Panel>
  );
}
