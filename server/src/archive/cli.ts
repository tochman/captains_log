import { ROOT_FOLDER_NAME, bootstrapJournal } from '../journal/bootstrap';
import type { JournalStore } from '../journal/store';
import type { Session } from './login';
import type { createArchiveReader, createMonthWriter } from './docs-api';
import { importMonths, undoMonth, type ImportDeps } from './import';
import { planMonths } from './plan';
import { readArchive } from './read-archive';
import { buildReport } from './report';

export interface Args {
  doc: string | undefined;
  apply: boolean;
  drop: string[];
  only: string[] | undefined;
  tab: number;
  root: string | undefined;
  undo: string | undefined;
  force: boolean;
  report: string | undefined;
  port: number;
}

/** `--env-file <path>` or `--env-file=<path>` out of the arguments; the wiring script loads the file before anything else is read (FR-A16). */
export function extractEnvFile(argv: string[]): { argv: string[]; envFile: string | undefined } {
  const at = argv.findIndex((a) => a === '--env-file' || a.startsWith('--env-file='));
  if (at < 0) return { argv, envFile: undefined };
  const inline = argv[at]!.startsWith('--env-file=') ? argv[at]!.slice('--env-file='.length) : undefined;
  const file = inline ?? argv[at + 1];
  if (!file) throw new Error('--env-file needs a path');
  return { argv: argv.filter((_, i) => i !== at && !(inline === undefined && i === at + 1)), envFile: file };
}

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALUE = new Set(['doc', 'drop', 'only', 'tab', 'root', 'undo', 'report', 'port']);
const FLAG = new Set(['apply', 'force']);
const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

export function parseArgs(argv: string[]): Args {
  const raw: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z]+)(?:=(.*))?$/.exec(argv[i]!);
    if (!m || !(VALUE.has(m[1]!) || FLAG.has(m[1]!))) throw new Error(`unknown option: ${argv[i]}`);
    const name = m[1]!;
    if (FLAG.has(name)) raw[name] = true;
    else raw[name] = m[2] ?? argv[++i] ?? '';
  }
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string) : undefined);
  const only = str('only') === undefined ? undefined : list(str('only')!);
  for (const k of [...(only ?? []), ...(str('undo') ? [str('undo')!] : [])]) if (!MONTH_KEY.test(k)) throw new Error(`months are written YYYY-MM, not "${k}"`);
  const number = (k: string, fallback: number) => {
    const v = str(k);
    if (v === undefined) return fallback;
    if (!/^\d+$/.test(v)) throw new Error(`--${k} must be a number`);
    return Number(v);
  };
  if (!str('doc') && !str('undo')) throw new Error('--doc <document id> is required');
  return {
    doc: str('doc'),
    apply: raw.apply === true,
    drop: list(str('drop') ?? ''),
    only,
    tab: number('tab', 0),
    root: str('root'),
    undo: str('undo'),
    force: raw.force === true,
    report: str('report'),
    port: number('port', 8765),
  };
}

export interface CliDeps {
  env: Record<string, string | undefined>;
  out: (line: string) => void;
  signIn: (o: { clientId: string; clientSecret: string; ownerSub: string; write: boolean; port: number }) => Promise<Session>;
  archiveReader: (session: Session) => ReturnType<typeof createArchiveReader>;
  store: (session: Session) => JournalStore;
  writer: (session: Session) => ImportDeps['writer'] & Partial<ReturnType<typeof createMonthWriter>>;
  writeFile: (path: string, text: string) => Promise<void>;
  now: () => Date;
}

async function findRoot(store: JournalStore, given: string | undefined): Promise<string | null> {
  if (given) return given;
  return (await store.listChildren('root')).find((c) => c.kind === 'folder' && c.name === ROOT_FOLDER_NAME)?.id ?? null;
}

/** The whole command, returning its exit code. Prints counts, dates and kinds only (spec 004 FR-A03). */
export async function runImportCli(argv: string[], d: CliDeps): Promise<number> {
  try {
    return await run(argv, d);
  } catch (e) {
    d.out(`Error: ${(e as Error).message}`);
    return 1;
  }
}

async function run(argv: string[], d: CliDeps): Promise<number> {
  const args = parseArgs(argv);
  const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'OWNER_GOOGLE_SUB'].filter((k) => !d.env[k]);
  if (missing.length) throw new Error(`missing settings: ${missing.join(', ')} (the same values the server uses)`);
  const write = args.apply || args.undo !== undefined;
  const session = await d.signIn({ clientId: d.env.GOOGLE_CLIENT_ID!, clientSecret: d.env.GOOGLE_CLIENT_SECRET!, ownerSub: d.env.OWNER_GOOGLE_SUB!, write, port: args.port });
  const lines: string[] = [];
  const say = (line: string) => {
    lines.push(line);
    d.out(line);
  };

  const connect = async () => {
    const store = d.store(session);
    const rootFolderId = await findRoot(store, args.root);
    if (!rootFolderId) throw new Error(`the "${ROOT_FOLDER_NAME}" folder was not found; open the app and connect Google once, or pass --root <folder id>`);
    await bootstrapJournal(store, { timezone: d.env.OWNER_TIMEZONE ?? 'Europe/Stockholm', now: d.now(), knownRootFolderId: rootFolderId });
    return { store, rootFolderId, writer: d.writer(session), now: d.now, log: say } satisfies ImportDeps;
  };

  if (args.undo) {
    const r = await undoMonth(await connect(), args.undo, { force: args.force });
    if (!r.ok) say(r.reason);
    return r.ok ? 0 : 1;
  }

  const { body, lists, tabCount } = await d.archiveReader(session).getDocument(args.doc!, args.tab);
  const read = readArchive(body, lists);
  const plan = planMonths(read);
  const report = buildReport(read, plan, { drop: args.drop, tabCount });
  report.lines.forEach(say);

  const unknown = (args.only ?? []).filter((k) => !plan.months.some((m) => `${m.year}-${String(m.month).padStart(2, '0')}` === k));
  if (unknown.length) {
    say(`--only names months the archive does not have: ${unknown.join(', ')}`);
    return 1;
  }
  if (args.report) await d.writeFile(args.report, `${lines.join('\n')}\n`);

  if (!args.apply) {
    say(report.blockers.length ? `Dry run: nothing was written. Before --apply: ${report.blockers.join('; ')}.` : 'Dry run: nothing was written. Nothing stands in the way of --apply.');
    return 0;
  }
  if (report.blockers.length) {
    say(`Not writing anything: ${report.blockers.join('; ')}.`);
    return 1;
  }

  const result = await importMonths(await connect(), plan, { only: args.only });
  for (const m of result.months) say(`${m.title}: ${m.status}${m.reason ? ` (${m.reason})` : ''}`);
  if (result.aborted) say(`Stopped: ${result.aborted}. Fix that and run the same command again; finished months are skipped.`);
  return result.aborted ? 1 : 0;
}
