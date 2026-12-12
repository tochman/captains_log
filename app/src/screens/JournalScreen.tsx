import { useEffect, useState, type ComponentProps } from 'react';
import type { PendingListItem } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import type { Recorder } from '../capture/recorder';
import { Button } from '../ui/Button';
import { Flags } from './Flags';
import { JournalFlow, type Local } from './JournalFlow';
import { Pending } from './Pending';

/**
 * The Journal tab: pending entries (with unexpected-change flags above them), recordings still
 * waiting on the phone, and an entry opened for review. Built afresh on every visit, so the list
 * is current.
 */
export function JournalScreen(d: {
  api: ApiClient;
  recorder: Recorder;
  local: Local;
  audio: ComponentProps<typeof Pending>['audio'];
  listLocal: () => Promise<string[]>;
  uploadLocal: () => Promise<unknown>;
  syncReminders: (items: PendingListItem[]) => Promise<{ enabled: boolean }>;
  /** Reload the account (attention count) after the list was loaded. */
  refreshAccount: () => Promise<void>;
  /** An entry stopped being pending: reminders for it must go. */
  onItemsChanged: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [localCount, setLocalCount] = useState(0);
  const [reloads, setReloads] = useState(0); // an acknowledged flag resumes paused entries: reload the list
  useEffect(() => void d.listLocal().then((ids) => setLocalCount(ids.length)), [openId]);
  if (openId) {
    return (
      <>
        <Button onClick={() => setOpenId(null)}>Back to Journal</Button>
        <JournalFlow api={d.api} recorder={d.recorder} local={d.local} resumeId={openId} onItemsChanged={d.onItemsChanged} />
      </>
    );
  }
  return (
    <Pending
      key={reloads}
      api={d.api}
      audio={d.audio}
      onOpen={setOpenId}
      localCount={localCount}
      uploadLocal={async () => {
        await d.uploadLocal();
        setLocalCount((await d.listLocal()).length);
      }}
      syncReminders={d.syncReminders}
      onLoaded={() => void d.refreshAccount()}
    >
      <Flags api={d.api} onChange={() => setReloads((n) => n + 1)} />
    </Pending>
  );
}
