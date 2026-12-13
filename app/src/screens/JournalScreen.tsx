import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import type { PendingListItem } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import type { Recorder } from '../capture/recorder';
import { Button } from '../ui/Button';
import { Flags } from './Flags';
import { JournalFlow, type Local } from './JournalFlow';
import { JournalIndex } from './JournalIndex';
import { OnPhone } from './OnPhone';
import { Pending } from './Pending';

/**
 * The Journal tab: unexpected-change flags, recordings still on the phone (stopped but not yet
 * submitted, or queued after a failed upload), pending entries, the journal index by year and month,
 * and an entry opened for review.
 * Built afresh on every visit, so the lists are current.
 */
export function JournalScreen(d: {
  api: ApiClient;
  recorder: Recorder;
  local: Local & { markReceived: (id: string) => Promise<void> };
  audio: ComponentProps<typeof Pending>['audio'];
  /** Recordings queued for upload. */
  listLocal: () => Promise<string[]>;
  /** Recordings stopped but not yet submitted. */
  listHeld: () => Promise<string[]>;
  syncReminders: (items: PendingListItem[]) => Promise<{ enabled: boolean }>;
  /** Reload the account (attention count) after the list was loaded. */
  refreshAccount: () => Promise<void>;
  /** An entry stopped being pending: reminders for it must go. */
  onItemsChanged: () => void;
  /** What is on the phone changed: the attention count needs a refresh. */
  onLocalChanged: () => void;
  /** Hands a Google Docs link to the phone, outside the app. */
  openLink: (url: string) => void | Promise<unknown>;
  /** Gets a recording to the server: transcribed on the phone, or uploaded for the cloud (spec 007). */
  deliver?: (id: string, audio: Blob) => Promise<unknown>;
  /** Why the cloud transcribed an entry, for its review (spec 007 FR-L08). */
  cloudReasons?: { get: (id: string) => import('../transcribe/types').CloudReason | undefined; clear: (id: string) => void };
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [held, setHeld] = useState<string[]>([]);
  const [queued, setQueued] = useState<string[]>([]);
  const [reloads, setReloads] = useState(0); // an acknowledged flag or an upload changes the list: reload it

  const refreshLocal = useCallback(async () => {
    setHeld(await d.listHeld());
    setQueued(await d.listLocal());
  }, []);
  useEffect(() => void refreshLocal().catch(() => {}), [openId, refreshLocal]);

  if (openId) {
    return (
      <>
        <Button onClick={() => setOpenId(null)}>Back to Journal</Button>
        <JournalFlow
          api={d.api}
          recorder={d.recorder}
          local={d.local}
          resumeId={openId}
          cloudReasons={d.cloudReasons}
          openLink={d.openLink}
          onItemsChanged={d.onItemsChanged}
          onLocalChanged={d.onLocalChanged}
        />
      </>
    );
  }
  return (
    <>
      <Pending
        key={reloads}
        api={d.api}
        audio={d.audio}
        onOpen={setOpenId}
        syncReminders={d.syncReminders}
        onLoaded={() => void d.refreshAccount()}
      >
        <Flags api={d.api} onChange={() => setReloads((n) => n + 1)} />
        <OnPhone
          held={held}
          queued={queued}
          local={d.local}
          api={d.api}
          deliver={d.deliver}
          onChanged={() => {
            void refreshLocal().catch(() => {});
            d.onLocalChanged();
          }}
          onUploaded={(id, from) => (from === 'held' ? setOpenId(id) : setReloads((n) => n + 1))}
        />
      </Pending>
      <JournalIndex api={d.api} openLink={d.openLink} />
    </>
  );
}
