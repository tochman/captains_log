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
  /** Account actions return when done, so their buttons show busy meanwhile. */
  signOut: () => Promise<void>;
  disconnectGoogle: () => Promise<void>;
  attentionCount: number;
  /** Alerts and the Google banner, for the app shell to show inside its frame. */
  notice: ReactNode;
  /** The owner's Google display name for the header, when Google gave one. */
  name: string | null;
  googleStatus: Me['google']['status'];
  /** Opens Google's consent in Custom Tabs; offered in Settings. */
  connectGoogle: () => Promise<void>;
  /** Reloads the account (attention count, Google status) after something changed. */
  refresh: () => Promise<void>;
};

const GOOGLE_MESSAGES = {
  cancelled: 'Connecting Google was cancelled.',
  error: "Google access was not granted as needed. Please allow access to files created by Captain's Log.",
  'setup-failed': 'Google is connected, but the journal folder could not be set up yet. It will be tried again automatically.',
} as const;

const message = (e: unknown) => (e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');

/** One line on every screen; the connect action itself lives in Settings (owner request, 2026-12-11). */
function GoogleNotice({ status }: { status: Me['google']['status'] }) {
  return (
    <section aria-label="Google connection" className="cl-notice">
      <span aria-hidden="true">!</span>
      <p>{status === 'NOT_CONNECTED' ? 'Google Docs not connected · Fix in Settings' : 'Google Docs access lost · Fix in Settings'}</p>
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
        <GoogleNotice status={google} />
      )}
    </>
  );

  const account: Account = {
    notice,
    attentionCount: typeof me === 'object' ? me.attentionCount : 0,
    name: typeof me === 'object' ? me.name : null,
    googleStatus: typeof me === 'object' ? me.google.status : 'NOT_CONNECTED',
    signOut: () =>
      run(async () => {
        await api.signOut();
        setMe('signed-out');
      }),
    connectGoogle: () => run(async () => openBrowser((await api.startGoogleConnect()).url)),
    refresh: load,
    disconnectGoogle: () =>
      run(async () => {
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
        <Button variant="primary" onClick={() => run(load)}>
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
          <Button variant="primary" onClick={() => run(() => openBrowser(`${baseUrl}/api/auth/signin/start`))}>
            Sign in with Google
          </Button>
        </Panel>
      </Framed>
    );
  }
  return <>{children(account)}</>;
}

export function AccountScreen({ account }: { account: Account }) {
  const connected = account.googleStatus === 'CONNECTED';
  return (
    <>
      <ScreenTitle title="Settings" />
      <Panel title="Account" icon="settings">
        {account.name && <p>Signed in as {account.name}</p>}
        <Destination title="Google Docs" detail="Captain’s Log journal" status={account.googleStatus} />
        {connected ? null : (
          <Button variant="primary" onClick={account.connectGoogle}>
            {account.googleStatus === 'NOT_CONNECTED' ? 'Connect Google' : 'Reconnect Google'}
          </Button>
        )}
        <div className="cl-actions">
          {account.googleStatus !== 'NOT_CONNECTED' && <Button onClick={account.disconnectGoogle}>Disconnect Google</Button>}
          <Button onClick={account.signOut}>Sign out</Button>
        </div>
      </Panel>
    </>
  );
}
