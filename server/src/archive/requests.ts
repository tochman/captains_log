import type { MonthPlan } from './plan';
import type { RichParagraph, Run } from './read-archive';

/** Google accepts large batches, but small ones are easier to retry and well under any limit. */
export const MAX_REQUESTS_PER_BATCH = 400;

type Unit = { kind: 'marker'; date: string } | { kind: 'blank' } | { kind: 'para'; p: RichParagraph };
type Chip = { dateFormat: string; locale: string };

const FIELDS = ['bold', 'italic', 'underline', 'strikethrough', 'link'] as const;
const tabs = (p: RichParagraph) => (p.bullet ? p.bullet.level : 0);
const text = (p: RichParagraph) => '\t'.repeat(tabs(p)) + p.runs.map((r) => r.text).join('');
const length = (u: Unit) => (u.kind === 'marker' ? 2 : u.kind === 'blank' ? 1 : text(u.p).length + 1);
const styledRuns = (p: RichParagraph) => p.runs.filter((r) => FIELDS.some((f) => r[f] !== undefined));
const cost = (u: Unit) => (u.kind === 'marker' ? 2 : u.kind === 'blank' ? 1 : 1 + styledRuns(u.p).length + (u.p.style === 'NORMAL_TEXT' ? 0 : 1));

function units(month: MonthPlan): Unit[] {
  return month.days.flatMap((d): Unit[] => [
    { kind: 'marker', date: d.date },
    { kind: 'blank' },
    ...d.paragraphs.map((p): Unit => (p.runs.length === 0 && !p.bullet && p.style === 'NORMAL_TEXT' ? { kind: 'blank' } : { kind: 'para', p })),
    { kind: 'blank' },
  ]);
}

/**
 * The batchUpdate requests that fill a new, empty Google Doc with one month (spec 004 FR-A05,
 * FR-A06), as a list of batches to send in order. Text goes in a chunk at a time before the document's
 * own closing newline, then each chunk's styles; bullet lists come last, from the end of the document
 * to the start, because creating a bullet removes the tabs that give its nesting and so moves
 * everything after it.
 */
export function buildMonthRequests(month: MonthPlan, chip: Chip): object[][] {
  const all = units(month);
  const chunks: Unit[][] = [];
  let current: Unit[] = [];
  let used = 2; // the chunk-wide paragraph and text style resets
  for (const u of all) {
    if (current.length && used + cost(u) > MAX_REQUESTS_PER_BATCH) {
      chunks.push(current);
      current = [];
      used = 2;
    }
    current.push(u);
    used += cost(u);
  }
  if (current.length) chunks.push(current);

  const batches: object[][] = [];
  const bulletRuns: { start: number; end: number; ordered: boolean }[] = [];
  let cursor = 1; // a new document is one empty paragraph: new text goes in front of its newline
  let open: { start: number; end: number; ordered: boolean } | null = null;

  for (const chunk of chunks) {
    const requests: object[] = [];
    // Inserted last to first at one index, so they end up in order and no index has to be tracked.
    for (const u of [...chunk].reverse()) {
      if (u.kind === 'marker') {
        requests.push({ insertText: { location: { index: cursor }, text: '\n' } });
        requests.push({
          insertDate: {
            location: { index: cursor },
            dateElementProperties: { timestamp: `${u.date}T12:00:00Z`, dateFormat: chip.dateFormat, locale: chip.locale, timeFormat: 'TIME_FORMAT_DISABLED' },
          },
        });
      } else {
        requests.push({ insertText: { location: { index: cursor }, text: u.kind === 'blank' ? '\n' : `${text(u.p)}\n` } });
      }
    }
    const total = chunk.reduce((n, u) => n + length(u), 0);
    const whole = { startIndex: cursor, endIndex: cursor + total };
    requests.push({ updateParagraphStyle: { range: whole, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
    requests.push({ updateTextStyle: { range: whole, textStyle: {}, fields: FIELDS.join(',') } });

    let at = cursor;
    for (const u of chunk) {
      const end = at + length(u);
      if (u.kind === 'para') {
        if (u.p.style !== 'NORMAL_TEXT') {
          requests.push({ updateParagraphStyle: { range: { startIndex: at, endIndex: end }, paragraphStyle: { namedStyleType: u.p.style }, fields: 'namedStyleType' } });
        }
        let pos = at + tabs(u.p);
        for (const r of u.p.runs) {
          const runEnd = pos + r.text.length;
          if (FIELDS.some((f) => r[f] !== undefined)) requests.push({ updateTextStyle: { range: { startIndex: pos, endIndex: runEnd }, ...textStyle(r) } });
          pos = runEnd;
        }
        if (u.p.bullet) {
          if (open && open.ordered === u.p.bullet.ordered && open.end === at) open.end = end;
          else {
            open = { start: at, end, ordered: u.p.bullet.ordered };
            bulletRuns.push(open);
          }
        } else open = null;
      } else open = null;
      at = end;
    }
    cursor += total;
    batches.push(requests);
  }

  const bullets = bulletRuns
    .sort((a, b) => b.start - a.start)
    .map((r) => ({
      createParagraphBullets: {
        range: { startIndex: r.start, endIndex: r.end },
        bulletPreset: r.ordered ? 'NUMBERED_DECIMAL_ALPHA_ROMAN' : 'BULLET_DISC_CIRCLE_SQUARE',
      },
    }));
  for (let i = 0; i < bullets.length; i += MAX_REQUESTS_PER_BATCH) batches.push(bullets.slice(i, i + MAX_REQUESTS_PER_BATCH));
  return batches;
}

function textStyle(r: Run) {
  const style: Record<string, unknown> = {};
  const fields: string[] = [];
  for (const f of FIELDS) {
    if (r[f] === undefined) continue;
    style[f] = f === 'link' ? { url: r.link } : true;
    fields.push(f);
  }
  return { textStyle: style, fields: fields.join(',') };
}
