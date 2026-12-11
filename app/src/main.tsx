import { createRoot } from 'react-dom/client';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { App } from './App';
import { createApiClient } from './api/client';
import { createRecorder } from './capture/recorder';
import { saveLocal, deleteLocal } from './capture/local-audio';
import { JournalFlow } from './screens/JournalFlow';
import { AccountScreen, AuthGate } from './screens/SignIn';

// Composition root: real browser/Capacitor dependencies (not unit-tested; see vitest coverage exclude).
const baseUrl = import.meta.env.VITE_API_BASE_URL || location.origin;
const api = createApiClient(baseUrl);
const recorder = createRecorder({
  getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
  createMediaRecorder: (s) => new MediaRecorder(s),
  onAppBackground: (cb) => {
    const handle = CapApp.addListener('appStateChange', ({ isActive }) => !isActive && cb());
    return () => void handle.then((h) => h.remove());
  },
  setTimer: (cb, ms) => setTimeout(cb, ms),
  clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
});

// Google blocks OAuth in WebViews, so it runs in Custom Tabs and returns through the App Link.
// In a plain browser (local development) the same tab navigates and returns to /app/oauth-return.
const native = Capacitor.isNativePlatform();
const openBrowser = (url: string) => (native ? Browser.open({ url }) : Promise.resolve(location.assign(url)));
const onAppLink = (cb: (url: string) => void) => {
  if (!native) {
    if (location.pathname === '/app/oauth-return') {
      const url = location.href;
      history.replaceState(null, '', '/'); // drop the single-use code from the address bar
      cb(url);
    }
    return () => {};
  }
  const handle = CapApp.addListener('appUrlOpen', ({ url }) => {
    void Browser.close().catch(() => {}); // not supported on every platform
    cb(url);
  });
  return () => void handle.then((h) => h.remove());
};

const Record = () => <JournalFlow api={api} recorder={recorder} local={{ saveLocal, deleteLocal }} />;
const Pending = () => <p>Pending items arrive with user story 3.</p>;

createRoot(document.getElementById('root')!).render(
  <AuthGate api={api} baseUrl={baseUrl} openBrowser={openBrowser} onAppLink={onAppLink}>
    {(account) => <App screens={{ record: Record, pending: Pending, account: () => <AccountScreen account={account} /> }} />}
  </AuthGate>,
);
