import { describe, it, expect, vi } from 'vitest';
import { createAppLinkListener } from '../../src/auth/listen-app-link';

function rig(o: { native: boolean; pathname?: string; href?: string }) {
  let opened: (url: string) => void = () => {};
  const remove = vi.fn();
  const history = { replaceState: vi.fn() };
  const closeBrowser = vi.fn(async () => {});
  const listen = createAppLinkListener({
    native: o.native,
    location: { pathname: o.pathname ?? '/', href: o.href ?? 'http://localhost/' },
    history,
    onUrlOpen: (cb) => {
      opened = cb;
      return remove;
    },
    closeBrowser,
  });
  return { listen, open: (url: string) => opened(url), remove, history, closeBrowser };
}

describe('the return from Google (research.md §R1)', () => {
  it('in a plain browser: reads the return from the address, then removes the single-use code from it', () => {
    const r = rig({ native: false, pathname: '/app/oauth-return', href: 'http://localhost:5173/app/oauth-return?code=abc' });
    const cb = vi.fn();
    const stop = r.listen(cb);
    expect(cb).toHaveBeenCalledWith('http://localhost:5173/app/oauth-return?code=abc');
    expect(r.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    expect(() => stop()).not.toThrow();
  });

  it('in a plain browser on any other page: nothing happens', () => {
    const r = rig({ native: false, pathname: '/' });
    const cb = vi.fn();
    r.listen(cb);
    expect(cb).not.toHaveBeenCalled();
    expect(r.history.replaceState).not.toHaveBeenCalled();
  });

  it('in the app: closes the browser tab and hands over the link the system opened', async () => {
    const r = rig({ native: true });
    const cb = vi.fn();
    const stop = r.listen(cb);
    expect(cb).not.toHaveBeenCalled();
    r.open('https://log.example.test/app/oauth-return?code=abc');
    expect(r.closeBrowser).toHaveBeenCalledOnce();
    expect(cb).toHaveBeenCalledWith('https://log.example.test/app/oauth-return?code=abc');
    stop();
    expect(r.remove).toHaveBeenCalledOnce();
  });

  it('in the app: a browser that cannot be closed does not stop the link being handled', () => {
    const r = rig({ native: true });
    r.closeBrowser.mockRejectedValueOnce(new Error('not supported on this platform'));
    const cb = vi.fn();
    r.listen(cb);
    r.open('https://log.example.test/app/oauth-return?google=connected');
    expect(cb).toHaveBeenCalledOnce();
  });
});
