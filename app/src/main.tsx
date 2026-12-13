import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from './App';
import { createApiClient } from './api/client';
import { createKeepAwake, type KeepAwakePlugin } from './capture/keep-awake';
import { createRecorder } from './capture/recorder';
import { saveLocal, holdLocal, deleteLocal, listLocal, listHeld, loadLocal, markReceived, listKept, pruneKept, saveTranscript, loadTranscript, deleteTranscript, isQueued, queuedRecordingPath } from './capture/local-audio';
import { createLevelMeter } from './capture/level-meter';
import { uploadLocalRecordings } from './capture/upload';
import { syncReminders } from './notifications/reminders';
import { createReminderKeeper } from './notifications/keep-current';
import { createUnsentTracker } from './capture/unsent';
import { ReminderStatus } from './notifications/ReminderStatus';
import { createTurnOnReminders } from './notifications/turn-on';
import { createAppLinkListener } from './auth/listen-app-link';
import { JournalScreen } from './screens/JournalScreen';
import { Privacy } from './screens/Privacy';
import { JournalFlow } from './screens/JournalFlow';
import { AccountScreen, AuthGate, type Account } from './screens/SignIn';
import { Splash } from './ui/Splash';
import { SettingsSoftware } from './screens/SettingsSoftware';
import { SettingsTranscription } from './screens/SettingsTranscription';
import { createChecksumReader, type BuildInfoPlugin } from './software/checksum';
import { readSoftwareInfo } from './software/reader';
import { TranscriptionOffer } from './screens/TranscriptionOffer';
import { createDeliverer } from './transcribe/deliver';
import { createModelManager } from './transcribe/manager';
import { createNativeEngine, type TranscribePlugin } from './transcribe/native-engine';
import { createCloudReasons } from './transcribe/cloud-reason';
import { createOfferFlag } from './transcribe/offer';
import { createSettingsStore } from './transcribe/settings';
import { createLocalTranscriber } from './transcribe/transcriber';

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
  keepAwake: createKeepAwake(Capacitor.isNativePlatform() ? registerPlugin<KeepAwakePlugin>('KeepAwake') : null),
});

// Sign-in runs in Custom Tabs and returns through the App Link (createAppLinkListener).
const native = Capacitor.isNativePlatform();
const openBrowser = (url: string) => (native ? Browser.open({ url }) : Promise.resolve(location.assign(url)));
// A Google Docs link opens outside the app (a Custom Tab on the phone), so the Journal screen is as it was on return.
const openLink = (url: string) => (native ? Browser.open({ url }) : Promise.resolve(void window.open(url, '_blank', 'noopener')));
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

const local = { saveLocal, holdLocal, deleteLocal, listLocal, loadLocal, markReceived };

// Transcribing on the phone (spec 007): the native plugin (Android) behind the engine port, the owner's
// choices, the models, and the one road every recording takes to the server: the phone first, the cloud if it cannot.
const transcriptionSettings = createSettingsStore(localStorage);
const engine = createNativeEngine(native ? registerPlugin<TranscribePlugin>('Transcribe') : null);
const modelManager = createModelManager({ engine, settings: transcriptionSettings });
const cloudReasons = createCloudReasons(localStorage);
const deliver = createDeliverer({
  api,
  local: { markReceived, saveTranscript, loadTranscript, deleteTranscript, isQueued },
  reasons: cloudReasons,
  transcriber: createLocalTranscriber({ engine, settings: transcriptionSettings.get }),
  recordingPath: queuedRecordingPath,
});
const transcriptionOffer = createOfferFlag(localStorage);

// Software information (spec 008): the checksum of the installed package comes from the phone itself.
const readChecksum = createChecksumReader(native ? registerPlugin<BuildInfoPlugin>('BuildInfo') : null);
const copyText = (text: string) => navigator.clipboard.writeText(text);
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

// Recordings on the phone that the server does not have yet: counted for the attention badge, and the
// upload queue is tried at start-up and again every time the app returns to the front (US3, FR-012).
const uploadLocal = () => uploadLocalRecordings(api, local, deliver);
void uploadLocal().catch(() => {});
const unsent = createUnsentTracker({
  listHeld,
  listQueued: listLocal,
  uploadQueued: uploadLocal,
  onResume: (cb) => {
    const handle = CapApp.addListener('appStateChange', ({ isActive }) => isActive && cb());
    return () => void handle.then((h) => h.remove());
  },
});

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
      deliver={deliver}
      cloudReasons={cloudReasons}
      openAppSettings={openAppSettings}
      openLink={openLink}
      onItemsChanged={() => void reminders.refresh()}
      onLocalChanged={() => void unsent.refresh()}
    />
  );
}
function Settings() {
  const account = useAccount();
  return account ? (
    <>
      <AccountScreen account={account} />
      <SettingsTranscription manager={modelManager} settings={transcriptionSettings} />
      <Privacy api={api} />
      <SettingsSoftware read={() => readSoftwareInfo()} checksum={readChecksum} copy={copyText} />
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
      listHeld={listHeld}
      syncReminders={(items) => syncReminders(items, LocalNotifications)}
      refreshAccount={async () => void (await account?.refresh())}
      onItemsChanged={() => void reminders.refresh()}
      onLocalChanged={() => void unsent.refresh()}
      openLink={openLink}
      deliver={deliver}
      cloudReasons={cloudReasons}
    />
  );
}

const SCREENS = { record: Record, journal: Journal, settings: Settings };

// Signed in: the attention count is the server's plus the recordings still on the phone.
function SignedIn({ account }: { account: Account }) {
  const [onPhone, setOnPhone] = useState(unsent.count());
  useEffect(() => {
    const off = unsent.onCount(setOnPhone);
    const stop = unsent.start();
    return () => {
      off();
      stop();
    };
  }, []);
  return (
    <AccountContext.Provider value={account}>
      <App
        attention={account.attentionCount + onPhone}
        notice={
          <>
            {account.notice}
            <ReminderStatus keeper={reminders} turnOn={turnOnReminders} />
            <TranscriptionOffer manager={modelManager} settings={transcriptionSettings} offer={transcriptionOffer} />
          </>
        }
        owner={account.name}
        googleStatus={account.googleStatus}
        screens={SCREENS}
      />
    </AccountContext.Provider>
  );
}

// The splash covers the session check: at least 0.8 s, then until it settles (at most 2 s).
function Root() {
  const [ready, setReady] = useState(false);
  const settle = useCallback(() => setReady(true), []);
  return (
    <>
      <AuthGate api={api} baseUrl={baseUrl} openBrowser={openBrowser} onAppLink={onAppLink} onSettled={settle}>
        {(account) => <SignedIn account={account} />}
      </AuthGate>
      <Splash ready={ready} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
