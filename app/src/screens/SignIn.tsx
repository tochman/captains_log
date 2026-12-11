import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Me } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { parseAppLink } from '../auth/app-link';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { ScreenTitle } from '../ui/ScreenTitle';
import { Destination } from '../ui/Destination';
import { LcarsFrame } from '../ui/LcarsFrame';

type Api = Pick<ApiClient, 'me' | 'createSession' | 'signOut' | 'startGoogleConnect' | 'disconnectGoogle'>;
export type Account = {
  signOut: () => void;
  disconnectGoogle: () => void;
  attentionCount: number;
  /** Alerts and the Google banner, for the app shell to show inside its frame. */
  notice: ReactNode;
  /** The owner's Google display name for the header, when Google gave one. */
  name: string | null;
  googleStatus: Me['google']['status'];
};

const GOOGLE_MESSAGES = {
  cancelled: 'Connecting Google was cancelled.',
  error: "Google access was not granted as needed. Please allow access to files created by Captain's Log.",
  'setup-failed': 'Google is connected, but the journal folder could not be set up yet. It will be tried again automatically.',
} as const;

const message = (e: unknown) => (e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');

function GoogleBanner({ status, onConnect }: { status: Me['google']['status']; onConnect: () => void }) {
  return (
    // A named region without a heading: it sits above the screen title on every screen.
    <section aria-label="Google connection" className="lcars-panel lcars-panel--attention cl-callout">
      <p className="cl-callout__title">Google connection</p>
      <p>
        {status === 'NOT_CONNECTED'
          ? 'Google is not connected yet. Connect it so entries can be saved to your journal.'
          : 'Captain’s Log no longer has access to your Google journal. Reconnect to keep saving entries.'}
      </p>
      <Button variant="primary" onClick={onConnect}>
        {status === 'NOT_CONNECTED' ? 'Connect Google' : 'Reconnect Google'}
      </Button>
    </section>
  );
}

/** Screens shown before sign-in get the same shell as the app: LCARS frame and safe-area padding. */
function Framed({ children }: { children: ReactNode }) {
  return (
    <div className="cl-shell">
      <LcarsFrame title="Captain's Log">{children}</LcarsFrame>
    </div>
  );
}

/** Owner sign-in gate (US2): nothing of the journal renders until /api/me succeeds (FR-001). */
export function AuthGate({
  api,
  baseUrl,
  openBrowser,
  onAppLink,
  onSettled,
  children,
}: {
  api: Api;
  baseUrl: string;
  openBrowser: (url: string) => Promise<void>;
  onAppLink: (cb: (url: string) => void) => () => void;
  /** Called once the first session check has an answer (signed in, signed out or offline): the splash can go. */
  onSettled?: () => void;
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

  const settled = me !== 'loading';
  useEffect(() => {
    if (settled) onSettled?.();
  }, [settled, onSettled]);

  const alert = error && (
    <p role="alert" className="cl-error">
      {error}
    </p>
  );

  const google = typeof me === 'object' && me.google.status !== 'CONNECTED' ? me.google.status : null;
  const notice = (alert || google) && (
    <>
      {alert}
      {google && (
        <GoogleBanner status={google} onConnect={() => void run(async () => openBrowser((await api.startGoogleConnect()).url))} />
      )}
    </>
  );

  const account: Account = {
    notice,
    attentionCount: typeof me === 'object' ? me.attentionCount : 0,
    name: typeof me === 'object' ? me.name : null,
    googleStatus: typeof me === 'object' ? me.google.status : 'NOT_CONNECTED',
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

  if (me === 'loading') {
    return (
      <Framed>
        <p role="status">Connecting…</p>
      </Framed>
    );
  }
  if (me === 'offline') {
    return (
      <Framed>
        {alert}
        <Button variant="primary" onClick={() => void run(load)}>
          Try again
        </Button>
      </Framed>
    );
  }
  if (me === 'signed-out') {
    return (
      <Framed>
        <ScreenTitle title="Sign in" />
        <Panel title="Private journal" icon="mic">
          {alert}
          <p>Captain’s Log is private. Sign in with the owner’s Google account.</p>
          <Button variant="primary" onClick={() => void run(() => openBrowser(`${baseUrl}/api/auth/signin/start`))}>
            Sign in with Google
          </Button>
        </Panel>
      </Framed>
    );
  }
  return <>{children(account)}</>;
}

export function AccountScreen({ account }: { account: Account }) {
  return (
    <>
      <ScreenTitle title="Settings" />
      <Destination title="Google Docs" detail="Captain’s Log journal" status={account.googleStatus} />
      <Panel title="Account" icon="settings">
        {account.name && <p>Signed in as {account.name}</p>}
        <div className="cl-actions">
          <Button onClick={account.disconnectGoogle}>Disconnect Google</Button>
          <Button onClick={account.signOut}>Sign out</Button>
        </div>
      </Panel>
    </>
  );
}
