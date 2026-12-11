import { createRoot } from 'react-dom/client';
import { App as CapApp } from '@capacitor/app';
import { App } from './App';
import { createApiClient } from './api/client';
import { createRecorder } from './capture/recorder';
import { saveLocal, deleteLocal } from './capture/local-audio';
import { JournalFlow } from './screens/JournalFlow';

// Composition root: real browser/Capacitor dependencies (not unit-tested; see vitest coverage exclude).
const api = createApiClient(import.meta.env.VITE_API_BASE_URL ?? '');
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

const Record = () => <JournalFlow api={api} recorder={recorder} local={{ saveLocal, deleteLocal }} />;
const Pending = () => <p>Pending items arrive with user story 3.</p>;

createRoot(document.getElementById('root')!).render(<App screens={{ record: Record, pending: Pending }} />);
