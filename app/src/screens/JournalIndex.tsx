import { useCallback, useEffect, useId, useState } from 'react';
import type { JournalIndex as Index } from '@captains-log/shared';
import type { ApiClient } from '../api/client';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

type Failure = { message: string; action: string };
type State = { kind: 'loading' } | { kind: 'ready'; index: Index } | { kind: 'failed'; failure: Failure };

const failureOf = (e: unknown): Failure =>
  e instanceof Error && e.name === 'ApiError'
    ? { message: e.message, action: (e as { action?: string }).action ?? 'RETRY' }
    : { message: 'Something went wrong. Please try again.', action: 'RETRY' };

/**
 * The journal by year and month (specs/005-journal-index). Years newest first, the newest open;
 * each available month opens its Google Doc through `openLink`. Built from metadata only: no entry
 * text ever reaches this screen. A failure is said in words with a next action, never shown as an
 * empty list (FR-J08).
 */
export function JournalIndex({ api, openLink }: { api: Pick<ApiClient, 'journalIndex'>; openLink: (url: string) => void | Promise<unknown> }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  // What the owner has opened or closed by hand; until then only the newest year is open.
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const [openError, setOpenError] = useState(false);
  const base = useId();

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', index: await api.journalIndex() });
    } catch (e) {
      setState({ kind: 'failed', failure: failureOf(e) });
    }
  }, [api]);
  useEffect(() => void load(), [load]);

  const open = async (url: string) => {
    setOpenError(false);
    try {
      await openLink(url);
    } catch {
      setOpenError(true);
    }
  };

  return (
    <Panel title="Journal index" icon="journal" className="cl-index-panel">
      {state.kind === 'loading' && <p role="status">Loading the journal…</p>}
      {state.kind === 'failed' && (
        <>
          <p role="alert" className="cl-error">
            {state.failure.message}
          </p>
          {state.failure.action === 'RECONNECT_GOOGLE' && <p>Reconnect Google in Settings.</p>}
          {state.failure.action !== 'RECONNECT_GOOGLE' && <Button onClick={load}>Try again</Button>}
        </>
      )}
      {state.kind === 'ready' && state.index.years.length === 0 && <p>Nothing has been written yet.</p>}
      {state.kind === 'ready' && state.index.years.length > 0 && (
        <>
          {openError && (
            <p role="alert" className="cl-error">
              Could not open the document. Please try again.
            </p>
          )}
          <ul aria-label="Journal index" className="cl-index">
            {state.index.years.map((y, i) => {
              const isOpen = toggled[y.year] ?? i === 0;
              const listId = `${base}-${y.year}`;
              return (
                <li key={y.year} className="cl-index__year">
                  <button type="button" className="cl-index__toggle" aria-expanded={isOpen} aria-controls={listId} onClick={() => setToggled({ ...toggled, [y.year]: !isOpen })}>
                    {y.year}
                  </button>
                  <ul id={listId} aria-label={String(y.year)} className="cl-index__months" hidden={!isOpen}>
                    {y.months.map((m) => {
                      const label = `${MONTHS[m.month - 1]} ${y.year}`;
                      return (
                        <li key={m.month} className="cl-index__month">
                          {m.available && m.url ? (
                            <button type="button" className="cl-index__link" onClick={() => open(m.url!)}>
                              {label}
                              {m.current && (
                                <>
                                  {' '}
                                  <span className="cl-index__tag">· current month</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="cl-index__gone">
                              {label} <span className="cl-index__tag">· unavailable</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}
