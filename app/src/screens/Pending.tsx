import { useCallback, useEffect, useState } from 'react';
import { FAILURE_MESSAGES, type PendingListItem, type PendingStage } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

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
const listWords = (w: string[]) => (w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : (w[0] ?? 'nothing'));

/** Pending items: stage and next action only, never content (US3, FR-038, FR-039). */
export function Pending({
  api,
  onOpen,
  localCount,
  uploadLocal,
  syncReminders,
}: {
  api: Api;
  onOpen: (id: string) => void;
  localCount: number;
  uploadLocal: () => Promise<unknown>;
  syncReminders: (items: PendingListItem[]) => Promise<{ enabled: boolean }>;
}) {
  const [items, setItems] = useState<PendingListItem[] | null>(null);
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
        setRemindersOn((await syncReminders(list)).enabled);
      }),
    [api, guard, syncReminders],
  );

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Panel title="Pending">
      {error && (
        <p role="alert" className="cl-error">
          {error}
        </p>
      )}
      {!remindersOn && <p className="cl-banner">Reminders are off. Allow notifications for Captain’s Log in Settings to be reminded about waiting entries.</p>}
      {localCount > 0 && (
        <Button variant="primary" onClick={() => void guard(async () => (await uploadLocal(), await load()))}>
          {`Upload ${localCount} recording${localCount > 1 ? 's' : ''}`}
        </Button>
      )}
      {items?.length === 0 && <p>Nothing is waiting.</p>}
      {!!items?.length && (
        <ul aria-label="Pending entries" className="cl-pending">
          {items.map((item) => (
            <li key={item.id} className="cl-pending__item">
              <strong>{STAGE_LABELS[item.stage]}</strong>
              {item.lastFailure && <p>{FAILURE_MESSAGES[item.lastFailure]}</p>}
              {item.remindDue && <p>This entry will be deleted automatically on {date(item.deleteAt)} unless you finish or discard it.</p>}
              {item.stage === 'READY_FOR_REVIEW' && <Button variant="primary" onClick={() => onOpen(item.id)}>Continue review</Button>}
              {(item.action === 'RETRY' || item.action === 'RETRY_LATER') && (
                <Button onClick={() => void guard(async () => (await api.retry(item.id), await load()))}>Retry now</Button>
              )}
              {item.action === 'RECONNECT_GOOGLE' && <p>Reconnect Google from the banner above, then retry.</p>}
              <Button onClick={() => void guard(async () => setConfirming({ id: item.id, ...(await api.discardPreview(item.id)) }))}>Discard…</Button>
              {confirming?.id === item.id && (
                <div role="group" aria-label="Confirm discard" className="cl-confirm">
                  <p>This permanently deletes {listWords(confirming.deletes.map((k) => KIND_WORDS[k as keyof typeof KIND_WORDS]))}.</p>
                  <Button
                    variant="primary"
                    onClick={() =>
                      void guard(async () => {
                        await api.discard(item.id);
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
  );
}
