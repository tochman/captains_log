import { createContext, useCallback, useContext, useState } from 'react';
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
import { createTurnOnReminders } from './notifications/turn-on';
import { createAppLinkListener } from './auth/listen-app-link';
import { JournalScreen } from './screens/JournalScreen';
import { Privacy } from './screens/Privacy';
import { JournalFlow } from './screens/JournalFlow';
import { AccountScreen, AuthGate, type Account } from './screens/SignIn';
import { Splash } from './ui/Splash';

// Composition root: builds the real browser and Capacitor dependencies and hands them to screens and
// modules that are tested with fakes. It holds no logic of its own (see the coverage exclude).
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

// Sign-in runs in Custom Tabs and returns through the App Link (createAppLinkListener).
const native = Capacitor.isNativePlatform();
const openBrowser = (url: string) => (native ? Browser.open({ url }) : Promise.resolve(location.assign(url)));
const onAppLink = createAppLinkListener({
  native,
  location,
  history,
  onUrlOpen: (cb) => {
    const handle = CapApp.addListener('appUrlOpen', ({ url }) => cb(url));
    return () => void handle.then((h) => h.remove());
  },
  closeBrowser: () => Browser.close(),
});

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
const turnOnReminders = createTurnOnReminders({
  requestPermissions: () => LocalNotifications.requestPermissions(),
  openSettings: openAppSettings,
  refresh: () => reminders.refresh(),
});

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
  return (
    <JournalScreen
      api={api}
      recorder={recorder}
      local={local}
      audio={keptAudio}
      listLocal={listLocal}
      uploadLocal={uploadLocal}
      syncReminders={(items) => syncReminders(items, LocalNotifications)}
      refreshAccount={async () => void (await account?.refresh())}
      onItemsChanged={() => void reminders.refresh()}
    />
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
