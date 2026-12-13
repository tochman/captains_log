import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthGate } from '../../src/screens/SignIn';
import { ApiError } from '../../src/api/client';

const BASE = 'https://log.example.test';
const me = (status = 'CONNECTED', name: string | null = 'Fictional Owner') => ({ owner: true as const, name, google: { status }, attentionCount: 0 });
const unauth = () => new ApiError('UNAUTHENTICATED', 'SIGN_IN', 401, 'Please sign in to continue.');

function setup(meResults: Array<ReturnType<typeof me> | Error>) {
  let linkHandler: (url: string) => void = () => {};
  const api = {
    me: vi.fn(async () => {
      const r = meResults.length > 1 ? meResults.shift()! : meResults[0]!;
      if (r instanceof Error) throw r;
      return r;
    }),
    createSession: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    startGoogleConnect: vi.fn(async () => ({ url: 'https://accounts.google.test/auth?x=1' })),
    disconnectGoogle: vi.fn(async () => ({ revokedAtGoogle: true })),
  };
  const openBrowser = vi.fn(async () => {});
  render(
    <AuthGate api={api as unknown as Parameters<typeof AuthGate>[0]["api"]} baseUrl={BASE} openBrowser={openBrowser} onAppLink={(cb) => ((linkHandler = cb), () => {})}>
      {(account) => (
        <div>
          {account.notice}
          <p>journal app</p>
          <button onClick={account.signOut}>Sign out</button>
          <button onClick={account.disconnectGoogle}>Disconnect Google</button>
          <button onClick={account.connectGoogle}>Settings: connect</button>
        </div>
      )}
    </AuthGate>,
  );
  return { api, openBrowser, link: (url: string) => act(async () => linkHandler(url)) };
}

describe('account actions report when they finish (busy buttons, owner feedback)', () => {
  it('connect, disconnect and sign-out return promises that settle after the work', async () => {
    let acc: import('../../src/screens/SignIn').Account | null = null;
    const api = {
      me: vi.fn(async () => me('NOT_CONNECTED')),
      createSession: vi.fn(async () => {}),
      signOut: vi.fn(async () => {}),
      startGoogleConnect: vi.fn(async () => ({ url: 'https://accounts.google.test/auth?x=1' })),
      disconnectGoogle: vi.fn(async () => ({ revokedAtGoogle: true })),
    };
    const openBrowser = vi.fn(async () => {});
    render(
      <AuthGate api={api as unknown as Parameters<typeof AuthGate>[0]['api']} baseUrl={BASE} openBrowser={openBrowser} onAppLink={() => () => {}}>
        {(account) => ((acc = account), <p>journal app</p>)}
      </AuthGate>,
    );
    await screen.findByText('journal app');
    const connect = acc!.connectGoogle();
    expect(connect).toBeInstanceOf(Promise);
    await act(async () => void (await connect));
    expect(openBrowser).toHaveBeenCalledWith('https://accounts.google.test/auth?x=1');
    const disconnect = acc!.disconnectGoogle();
    expect(disconnect).toBeInstanceOf(Promise);
    await act(async () => void (await disconnect));
    expect(api.disconnectGoogle).toHaveBeenCalled();
    const out = acc!.signOut();
    expect(out).toBeInstanceOf(Promise);
    await act(async () => void (await out));
    expect(api.signOut).toHaveBeenCalled();
  });

  it('refresh reloads the account, so the attention badge follows changes (owner, 2026-12-12)', async () => {
    let acc: import('../../src/screens/SignIn').Account | null = null;
    const counts = [{ ...me(), attentionCount: 2 }, { ...me(), attentionCount: 0 }];
    const api = { me: vi.fn(async () => counts.shift() ?? { ...me(), attentionCount: 0 }), createSession: vi.fn(), signOut: vi.fn(), startGoogleConnect: vi.fn(), disconnectGoogle: vi.fn() };
    render(
      <AuthGate api={api as unknown as Parameters<typeof AuthGate>[0]['api']} baseUrl={BASE} openBrowser={vi.fn()} onAppLink={() => () => {}}>
        {(account) => ((acc = account), <p>attention {account.attentionCount}</p>)}
      </AuthGate>,
    );
    expect(await screen.findByText('attention 2')).toBeInTheDocument();
    await act(async () => acc!.refresh());
    expect(screen.getByText('attention 0')).toBeInTheDocument();
  });

  it('shows "Sign in with Google" as busy until the browser has opened', async () => {
    let opened!: () => void;
    const api = { me: vi.fn(async () => Promise.reject(unauth())), createSession: vi.fn(), signOut: vi.fn(), startGoogleConnect: vi.fn(), disconnectGoogle: vi.fn() };
    const openBrowser = vi.fn(() => new Promise<void>((r) => (opened = r)));
    render(
      <AuthGate api={api as unknown as Parameters<typeof AuthGate>[0]['api']} baseUrl={BASE} openBrowser={openBrowser} onAppLink={() => () => {}}>
        {() => <p>journal app</p>}
      </AuthGate>,
    );
    const button = await screen.findByRole('button', { name: 'Sign in with Google' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    await act(async () => opened());
    expect(button).not.toHaveAttribute('aria-busy');
  });
});

describe('sign-in gate (US2)', () => {
  it('shows sign-in when not signed in, opening Google in Custom Tabs', async () => {
    const { openBrowser } = setup([unauth()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in with Google' }));
    expect(openBrowser).toHaveBeenCalledWith(`${BASE}/api/auth/signin/start`);
    expect(screen.queryByText('journal app')).toBeNull();
  });

  it('exchanges the App Link code and then shows the journal', async () => {
    const { api, link } = setup([unauth(), me()]);
    await screen.findByRole('button', { name: 'Sign in with Google' });
    await link(`${BASE}/app/oauth-return?code=one-time`);
    expect(api.createSession).toHaveBeenCalledWith('one-time');
    expect(await screen.findByText('journal app')).toBeInTheDocument();
  });

  it('explains a cancelled or expired sign-in', async () => {
    const { api, link } = setup([unauth()]);
    await screen.findByRole('button', { name: 'Sign in with Google' });
    await link(`${BASE}/app/oauth-return?error=cancelled`);
    expect(screen.getByRole('alert')).toHaveTextContent('Sign-in was cancelled');
    api.createSession.mockRejectedValueOnce(new ApiError('UNAUTHENTICATED', 'SIGN_IN', 401, 'Sign-in expired. Please sign in again.'));
    await link(`${BASE}/app/oauth-return?code=stale`);
    expect(screen.getByRole('alert')).toHaveTextContent('Sign-in expired');
    await link('https://evil.test/app/oauth-return?code=x');
    expect(api.createSession).toHaveBeenCalledTimes(1);
  });

  it.each(['NOT_CONNECTED', 'REVOKED', 'EXPIRED'])('shows a one-line Google notice pointing to Settings when %s, and connects from there', async (status) => {
    const { api, openBrowser, link } = setup([me(status), me()]);
    const banner = await screen.findByRole('region', { name: 'Google connection' });
    expect(banner).toHaveTextContent(status === 'NOT_CONNECTED' ? 'Google Docs not connected · Fix in Settings' : 'Google Docs access lost · Fix in Settings');
    expect(within(banner).queryByRole('button')).toBeNull(); // the action lives in Settings
    expect(screen.getByText('journal app')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Settings: connect' }));
    expect(api.startGoogleConnect).toHaveBeenCalled();
    expect(openBrowser).toHaveBeenCalledWith('https://accounts.google.test/auth?x=1');
    await link(`${BASE}/app/oauth-return?google=connected`);
    expect(screen.queryByRole('region', { name: 'Google connection' })).toBeNull();
  });

  it('explains Google results that need the owner', async () => {
    const { link } = setup([me('NOT_CONNECTED')]);
    await screen.findByRole('region', { name: 'Google connection' });
    await link(`${BASE}/app/oauth-return?google=error`);
    expect(screen.getByRole('alert')).toHaveTextContent(/files created by Captain's Log/);
    await link(`${BASE}/app/oauth-return?google=cancelled`);
    expect(screen.getByRole('alert')).toHaveTextContent(/cancelled/);
    await link(`${BASE}/app/oauth-return?google=setup-failed`);
    expect(screen.getByRole('alert')).toHaveTextContent(/tried again automatically/);
  });

  it('signs out and disconnects Google', async () => {
    const { api } = setup([me(), me('NOT_CONNECTED')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect Google' }));
    expect(await screen.findByRole('region', { name: 'Google connection' })).toBeInTheDocument();
    expect(api.disconnectGoogle).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(api.signOut).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  });

  it('says when revocation at Google could not be confirmed', async () => {
    const { api } = setup([me(), me('NOT_CONNECTED')]);
    api.disconnectGoogle.mockResolvedValueOnce({ revokedAtGoogle: false });
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Google account settings/);
  });

  it('offers a retry when the server cannot be reached', async () => {
    const { api } = setup([new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.'), me()]);
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('journal app')).toBeInTheDocument();
    expect(api.me).toHaveBeenCalledTimes(2);
  });
});

describe('screens before sign-in keep the app shell (found on a device, 2026-12-11)', () => {
  const inShell = () => {
    // LCARS frame and the safe-area shell: the app title heading and a main landmark wrap the content.
    expect(screen.getByRole('heading', { level: 1, name: "Captain's Log" })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('main').closest('.cl-shell')).not.toBeNull();
  };

  it('frames the connecting state', () => {
    setup([me()]);
    expect(screen.getByRole('status')).toHaveTextContent('Connecting');
    inShell();
  });

  it('frames the offline state, with the alert inside the main area', async () => {
    setup([new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.')]);
    const alert = await screen.findByRole('alert');
    inShell();
    expect(screen.getByRole('main')).toContainElement(alert);
  });

  it('frames the sign-in screen', async () => {
    setup([unauth()]);
    await screen.findByRole('button', { name: 'Sign in with Google' });
    inShell();
  });

  it('once signed in, hands banners and alerts to the app shell instead of rendering them outside it', async () => {
    let notice: unknown;
    render(
      <AuthGate
        api={{ me: async () => me('NOT_CONNECTED') } as never}
        baseUrl={BASE}
        openBrowser={vi.fn(async () => {})}
        onAppLink={() => () => {}}
      >
        {(account) => ((notice = account.notice), <p>journal app</p>)}
      </AuthGate>,
    );
    await screen.findByText('journal app');
    expect(screen.queryByRole('button', { name: 'Connect Google' })).toBeNull();
    expect(notice).toBeTruthy();
  });

  it('does not add a second frame once signed in (the app shell provides it)', async () => {
    setup([me()]);
    await screen.findByText('journal app');
    expect(screen.queryByRole('main')).toBeNull();
  });
});

describe('account details for the shell (UI drafts)', () => {
  it.each([
    ['CONNECTED', 'Fictional Owner'],
    ['NOT_CONNECTED', null],
  ])('passes the Google status (%s) and the owner name (%s) to the app', async (status, name) => {
    const seen = vi.fn();
    render(
      <AuthGate api={{ me: async () => me(status, name) } as never} baseUrl={BASE} openBrowser={vi.fn(async () => {})} onAppLink={() => () => {}}>
        {(account) => (seen(account.name, account.googleStatus), <p>journal app</p>)}
      </AuthGate>,
    );
    await screen.findByText('journal app');
    expect(seen).toHaveBeenLastCalledWith(name, status);
  });
});

describe('readiness signal for the splash', () => {
  it.each([
    ['signed in', () => me()],
    ['signed out', unauth],
    ['offline', () => new ApiError('NETWORK', 'RETRY', 0, 'No connection.')],
  ])('reports settled once the session check ends (%s)', async (_n, result) => {
    const onSettled = vi.fn();
    const r = result();
    render(
      <AuthGate
        api={{ me: async () => { if (r instanceof Error) throw r; return r; } } as never}
        baseUrl={BASE}
        openBrowser={vi.fn(async () => {})}
        onAppLink={() => () => {}}
        onSettled={onSettled}
      >
        {() => <p>journal app</p>}
      </AuthGate>,
    );
    expect(onSettled).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSettled).toHaveBeenCalled());
  });
});

describe('settings screen (UI drafts)', () => {
  it.each([
    ['NOT_CONNECTED', 'Connect Google', false],
    ['REVOKED', 'Reconnect Google', true],
    ['EXPIRED', 'Reconnect Google', true],
  ] as const)('offers %s → "%s" on the destination card, and Disconnect only when a connection record exists (%s)', async (googleStatus, label, canDisconnect) => {
    const { AccountScreen } = await import('../../src/screens/SignIn');
    const account = { refresh: vi.fn(), signOut: vi.fn(), disconnectGoogle: vi.fn(), connectGoogle: vi.fn(), attentionCount: 0, notice: null, name: null, googleStatus };
    render(<AccountScreen account={account} />);
    await userEvent.click(screen.getByRole('button', { name: label }));
    expect(account.connectGoogle).toHaveBeenCalled();
    // A revoked or expired grant still has stored credentials: the owner must be able to remove them (FR-004, US2).
    expect(screen.queryByRole('button', { name: 'Disconnect Google' }) !== null).toBe(canDisconnect);
    if (canDisconnect) {
      await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
      expect(account.disconnectGoogle).toHaveBeenCalled();
    }
  });

  it('says who is signed in and where the journal goes in one Account block, and says "Connected" only once (owner, 2026-12-13)', async () => {
    const { AccountScreen } = await import('../../src/screens/SignIn');
    const account = { refresh: vi.fn(), signOut: vi.fn(), disconnectGoogle: vi.fn(), connectGoogle: vi.fn(), attentionCount: 0, notice: null, name: 'Fictional Owner', googleStatus: 'CONNECTED' as const };
    render(<AccountScreen account={account} />);
    const block = screen.getByRole('region', { name: 'Account' });
    expect(block).toHaveTextContent('Fictional Owner');
    expect(block).toHaveTextContent('Google Docs');
    expect(block).toHaveTextContent('Connected');
    expect(screen.getAllByText('Google Docs')).toHaveLength(1);
    expect(screen.getAllByText(/^Connected$/)).toHaveLength(1);
    expect(screen.getAllByRole('region')).toHaveLength(1); // no second panel for the same thing
  });

  it('is titled Settings and shows the Google Docs destination in words', async () => {
    const { AccountScreen } = await import('../../src/screens/SignIn');
    const account = { refresh: vi.fn(), signOut: vi.fn(), disconnectGoogle: vi.fn(), attentionCount: 0, notice: null, name: 'Fictional Owner', googleStatus: 'CONNECTED' as const, connectGoogle: vi.fn() };
    render(<AccountScreen account={account} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Google Docs').closest('.cl-destination')).toHaveTextContent('Connected');
    expect(screen.getByRole('region', { name: 'Account' })).toHaveTextContent('Fictional Owner');
  });
});

describe('account screen', () => {
  it('offers sign-out and disconnect', async () => {
    const { AccountScreen } = await import('../../src/screens/SignIn');
    const account = { refresh: vi.fn(), signOut: vi.fn(), disconnectGoogle: vi.fn(), connectGoogle: vi.fn(), attentionCount: 0, notice: null, name: null, googleStatus: 'CONNECTED' as const };
    render(<AccountScreen account={account} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    expect(account.signOut).toHaveBeenCalled();
    expect(account.disconnectGoogle).toHaveBeenCalled();
  });
});
