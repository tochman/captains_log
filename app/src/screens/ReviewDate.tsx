import { useState } from 'react';
import type { JournalDateState } from '@captains-log/shared';
import { Button } from '../ui/Button';

const EARLIEST = '2000-01-01';
const format = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const dayBefore = (iso: string) => {
  const t = new Date(`${iso}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

/** "Monday 14 October 2024": a calendar date in words, with the weekday, whatever the device's own time zone. */
export const longDate = (iso: string) => format.format(new Date(`${iso}T12:00:00Z`)).replace(',', '');

/**
 * The date the entry will be saved under (spec 009 FR-D03, FR-D12): in words with the weekday, where it came from, a
 * Change date control, and, when what was said did not settle one date, the question with its candidates as buttons.
 * Choosing is by touch and needs no date picker. Rendered by the review; nothing here talks to the server.
 */
export function ReviewDate({ state, chosen, onChoose }: { state: JournalDateState | undefined; chosen: string | null; onChoose: (date: string) => void }) {
  const [picking, setPicking] = useState(false);
  if (!state) return null; // a server that does not know about dated entries: the entry is for today
  const date = chosen ?? state.date;
  // A date that was heard needs no label: saying it is what put it there (owner, 2026-12-13).
  const source = chosen ? 'Chosen by you' : state.source === 'TODAY' ? 'Today' : null;
  const asking = state.source === 'QUESTION' && !chosen;
  const yesterday = dayBefore(state.today);

  return (
    <div role="group" aria-label="Entry date" className="cl-entry-date">
      <p className="cl-entry-date__label">This entry will be saved under</p>
      <p className="cl-entry-date__date">
        <strong>{date ? longDate(date) : 'No date chosen yet'}</strong>
      </p>
      {source && <p className="cl-transcribed-by">{source}</p>}
      {asking && (
        <div role="status" className="cl-entry-date__question">
          <p>{state.question}</p>
          {(state.candidates ?? []).length > 0 && (
            <div className="cl-actions">
              {state.candidates!.map((c) => (
                <Button key={c} onClick={() => onChoose(c)}>
                  {longDate(c)}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="cl-actions">
        {date !== yesterday && (
          <Button onClick={() => onChoose(yesterday)} aria-label={`Yesterday, ${longDate(yesterday)}`}>
            Yesterday
          </Button>
        )}
        <Button aria-expanded={picking} onClick={() => setPicking(!picking)}>
          Change date
        </Button>
      </div>
      {picking && (
        <label className="cl-entry-date__picker">
          <span>Date</span>
          <input
            type="date"
            min={EARLIEST}
            max={state.today}
            value={date ?? ''}
            onChange={(e) => {
              if (e.target.value) onChoose(e.target.value); // clearing the field is not a choice
            }}
          />
        </label>
      )}
    </div>
  );
}
