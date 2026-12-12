import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FAILURE_MESSAGES, type Me, type PendingListItem, type PendingStage } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { Button } from '../ui/Button';
import { Destination } from '../ui/Destination';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Playback } from '../ui/Playback';
import { ScreenTitle } from '../ui/ScreenTitle';

type Api = Pick<ApiClient, 'listItems' | 'retry' | 'discardPreview' | 'discard'>;

const STAGE_LABELS: Partial<Record<PendingStage, string>> = {
  AWAITING_TRANSCRIPTION: 'Transcribing',
  TRANSCRIPTION_NEEDS_ACTION: 'Transcribing',
  AWAITING_COMPOSITION: 'Composing',
  COMPOSITION_NEEDS_ACTION: 'Composing',
  READY_FOR_REVIEW: 'Ready for review',
  AWAITING_SAVE: 'Saving',
  SAVE_NEEDS_ACTION: 'Saving',
};
const KIND_WORDS = { AUDIO: 'the recording', TRANSCRIPT: 'the transcription', COMPOSED: 'the draft', APPROVED: 'the approved text' } as const;

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const noteTitle = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `Voice note – ${day}, ${time}`;
};
const listWords = (w: string[]) => (w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : (w[0] ?? 'nothing'));

/** Journal screen: pending items (stage and next action only, never content; US3, FR-038, FR-039). */
export function Pending({
  api,
  onOpen,
  localCount,
  uploadLocal,
  syncReminders,
  googleStatus,
  audio,
  onLoaded,
  children,
}: {
  api: Api;
  onOpen: (id: string) => void;
  localCount: number;
  uploadLocal: () => Promise<unknown>;
  syncReminders: (items: PendingListItem[]) => Promise<{ enabled: boolean }>;
  googleStatus?: Me['google']['status'];
  /** Recordings kept on the phone until saved or discarded: playback and tidying. */
  audio?: {
    /** Prunes copies of entries no longer pending; returns the ids still kept. */
    kept: (pendingIds: string[]) => Promise<string[]>;
    load: (id: string) => Promise<Blob | null>;
    remove: (id: string) => Promise<void>;
  };
  /** Called after every reload of the list, e.g. to refresh the attention badge. */
  onLoaded?: () => void;
  /** Shown under the title, above the pending panel (unexpected-change flags). */
  children?: ReactNode;
}) {
  // A ref, so a new callback each render does not reload the list again.
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const [items, setItems] = useState<PendingListItem[] | null>(null);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [remindersOn, setRemindersOn] = useState(true);
  const [confirming, setConfirming] = useState<{ id: string; deletes: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guard = useCallback(async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error && e.name === 'ApiError' ? e.message : 'Something went wrong. Please try again.');
    }
  }, []);

  const load = useCallback(
    () =>
      guard(async () => {
        const list = await api.listItems();
        setItems(list);
        if (audio) setKept(new Set(await audio.kept(list.map((i) => i.id))));
        setRemindersOn((await syncReminders(list)).enabled);
        loaded.current?.();
      }),
    [api, guard, syncReminders, audio],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const count = items?.length ?? 0;
  return (
    <>
      <ScreenTitle title="Journal" />
      {children}
      {error && (
        <p role="alert" className="cl-error">
          {error}
        </p>
      )}
      {!remindersOn && <p className="cl-banner">Reminders are off. Allow notifications for Captain’s Log in Settings to be reminded about waiting entries.</p>}
      {localCount > 0 && (
        <Button variant="primary" onClick={() => guard(async () => (await uploadLocal(), await load()))}>
          {`Upload ${localCount} recording${localCount > 1 ? 's' : ''}`}
        </Button>
      )}
      <Panel title="Pending entries" icon="clock" tone={count ? 'attention' : undefined} className="cl-pending-panel">
        {count > 0 && <span className="cl-panel-count">{count === 1 ? '1 item' : `${count} items`}</span>}
        {items?.length === 0 && <p>Nothing is waiting.</p>}
        {!!items?.length && (
          <ul aria-label="Pending entries" className="cl-pending">
            {items.map((item) => (
              <li key={item.id} className="cl-pending__item">
                <div className="cl-pending__head">
                  <Icon name="mic" />
                  <div>
                    <strong>{noteTitle(item.createdAt)}</strong>
                    <span>{STAGE_LABELS[item.stage]}</span>
                  </div>
                </div>
                {audio && kept.has(item.id) && <Playback load={() => audio.load(item.id)} />}
                {item.lastFailure && <p>{FAILURE_MESSAGES[item.lastFailure]}</p>}
                {item.remindDue && <p>This entry will be deleted automatically on {date(item.deleteAt)} unless you finish or discard it.</p>}
                {item.action === 'RECONNECT_GOOGLE' && <p>Reconnect Google in Settings, then retry.</p>}
                <div className="cl-actions">
                  {(item.action === 'RETRY' || item.action === 'RETRY_LATER') && (
                    <Button onClick={() => guard(async () => (await api.retry(item.id), await load()))}>
                      <Icon name="retry" />
                      Retry
                    </Button>
                  )}
                  {item.stage === 'READY_FOR_REVIEW' && (
                    <Button variant="primary" onClick={() => onOpen(item.id)}>
                      <Icon name="pencil" />
                      Review
                    </Button>
                  )}
                  <Button onClick={() => guard(async () => setConfirming({ id: item.id, ...(await api.discardPreview(item.id)) }))}>Discard…</Button>
                </div>
                {confirming?.id === item.id && (
                  <div role="group" aria-label="Confirm discard" className="cl-confirm">
                    <p>This permanently deletes {listWords(confirming.deletes.map((k) => KIND_WORDS[k as keyof typeof KIND_WORDS]))}.</p>
                    <Button
                      variant="primary"
                      onClick={() =>
                        guard(async () => {
                          await api.discard(item.id);
                          await audio?.remove(item.id);
                          setConfirming(null);
                          await load();
                        })
                      }
                    >
                      Delete permanently
                    </Button>
                    <Button onClick={() => setConfirming(null)}>Keep it</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Destination title="Google Docs" detail="Captain’s Log journal" status={googleStatus} />
    </>
  );
}
