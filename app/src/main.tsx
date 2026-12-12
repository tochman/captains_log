import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from './App';
import { createApiClient } from './api/client';
import { createRecorder } from './capture/recorder';
import { saveLocal, deleteLocal, listLocal, loadLocal, markReceived, listKept, pruneKept } from './capture/local-audio';
import { createLevelMeter } from './capture/level-meter';
import { uploadLocalRecordings } from './capture/upload';
import { syncReminders } from './notifications/reminders';
import { createReminderKeeper } from './notifications/keep-current';
import { ReminderStatus } from './notifications/ReminderStatus';
import { Pending as PendingScreen } from './screens/Pending';
import { Flags } from './screens/Flags';
import { Privacy } from './screens/Privacy';
import { Button } from './ui/Button';
import { JournalFlow } from './screens/JournalFlow';
import { AccountScreen, AuthGate, type Account } from './screens/SignIn';
import { Splash } from './ui/Splash';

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
  createLevelMeter: (s) => createLevelMeter(s),
});

// Google blocks OAuth in WebViews, so it runs in Custom Tabs and returns through the App Link.
// In a plain browser (local development) the same tab navigates and returns to /app/oauth-return.
const native = Capacitor.isNativePlatform();
const openBrowser = (url: string) =>
  native ? Browser.open({ url }) : Promise.resolve(location.assign(url));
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

// Local plugin in android/app/src/main/java (AppSettingsPlugin): opens this app's page in the system settings.
const AppSettings = registerPlugin<{ open: () => Promise<void> }>('AppSettings');
const openAppSettings = native ? () => AppSettings.open() : undefined;

const local = { saveLocal, deleteLocal, listLocal, loadLocal, markReceived };
// Kept recordings for playback on Journal; copies of entries no longer pending are deleted here.
const keptAudio = {
  kept: async (pendingIds: string[]) => (await pruneKept(pendingIds), listKept()),
  load: loadLocal,
  remove: deleteLocal,
};
// Reminders follow the server's pending items at start, on resume and after a save or discard.
const reminders = createReminderKeeper({
  list: () => api.listItems(),
  sync: (items) => syncReminders(items, LocalNotifications),
  onResume: (cb) => {
    const handle = CapApp.addListener('appStateChange', ({ isActive }) => isActive && cb());
    return () => void handle.then((h) => h.remove());
  },
});
// Asks for notification permission; if Android will not ask again, opens this app's settings page.
async function turnOnReminders() {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== 'granted') await openAppSettings?.();
  await reminders.refresh();
}

const uploadLocal = () => uploadLocalRecordings(api, local);
void uploadLocal().catch(() => {}); // recordings kept after an interrupted upload (US3); listed on Pending if still here

// Account details reach the screens through context, so the screen components keep their identity
// and a recording in progress is never remounted when /api/me refreshes.
const AccountContext = createContext<Account | null>(null);
const useAccount = () => useContext(AccountContext);

function Record() {
  return (
    <JournalFlow
      api={api}
      recorder={recorder}
      local={local}
      openAppSettings={openAppSettings}
      onItemsChanged={() => void reminders.refresh()}
    />
  );
}
function Settings() {
  const account = useAccount();
  return account ? (
    <>
      <AccountScreen account={account} />
      <Privacy api={api} />
    </>
  ) : null;
}
function Journal() {
  const account = useAccount();
  const [openId, setOpenId] = useState<string | null>(null);
  const [localCount, setLocalCount] = useState(0);
  const [reloads, setReloads] = useState(0); // an acknowledged flag resumes paused entries: reload the list
  useEffect(() => void listLocal().then((ids) => setLocalCount(ids.length)), [openId]);
  if (openId) {
    return (
      <>
        <Button onClick={() => setOpenId(null)}>Back to Journal</Button>
        <JournalFlow api={api} recorder={recorder} local={local} resumeId={openId} onItemsChanged={() => void reminders.refresh()} />
      </>
    );
  }
  return (
    <>
      <PendingScreen
        key={reloads}
        api={api}
        audio={keptAudio}
        onOpen={setOpenId}
        localCount={localCount}
        uploadLocal={async () => {
          await uploadLocal();
          setLocalCount((await listLocal()).length);
        }}
        syncReminders={(items) => syncReminders(items, LocalNotifications)}
        onLoaded={() => void account?.refresh()}
      >
        <Flags api={api} onChange={() => setReloads((n) => n + 1)} />
      </PendingScreen>
    </>
  );
}

const SCREENS = { record: Record, journal: Journal, settings: Settings };

// The splash covers the session check: at least 0.8 s, then until it settles (at most 2 s).
function Root() {
  const [ready, setReady] = useState(false);
  const settle = useCallback(() => setReady(true), []);
  return (
    <>
      <AuthGate api={api} baseUrl={baseUrl} openBrowser={openBrowser} onAppLink={onAppLink} onSettled={settle}>
        {(account) => (
          <AccountContext.Provider value={account}>
            <App
              attention={account.attentionCount}
              notice={
                <>
                  {account.notice}
                  <ReminderStatus keeper={reminders} turnOn={turnOnReminders} />
                </>
              }
              owner={account.name}
              googleStatus={account.googleStatus}
              screens={SCREENS}
            />
          </AccountContext.Provider>
        )}
      </AuthGate>
      <Splash ready={ready} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
