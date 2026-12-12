/**
 * Google blocks OAuth in WebViews, so sign-in runs in Custom Tabs and returns through the verified
 * App Link. In a plain browser (local development) the same tab navigates and comes back to
 * /app/oauth-return, which is read from the address and then cleared.
 */
export function createAppLinkListener(d: {
  native: boolean;
  location: { pathname: string; href: string };
  history: { replaceState: (data: unknown, unused: string, url: string) => void };
  /** Subscribe to the system opening our link; returns an unsubscribe. */
  onUrlOpen: (cb: (url: string) => void) => () => void;
  closeBrowser: () => Promise<void>;
}) {
  return (cb: (url: string) => void) => {
    if (!d.native) {
      if (d.location.pathname === '/app/oauth-return') {
        const url = d.location.href;
        d.history.replaceState(null, '', '/'); // drop the single-use code from the address bar
        cb(url);
      }
      return () => {};
    }
    return d.onUrlOpen((url) => {
      void d.closeBrowser().catch(() => {}); // not supported on every platform
      cb(url);
    });
  };
}
