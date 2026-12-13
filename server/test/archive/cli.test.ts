import { describe, it, expect } from 'vitest';
import { createFakeJournalStore } from '../../src/google/fake-store';
import { bootstrapJournal } from '../../src/journal/bootstrap';
import { loadManifest } from '../../src/journal/manifest';
import { parseArgs, runImportCli, extractEnvFile, type CliDeps } from '../../src/archive/cli';
import { body, para, marker, table, lists } from '../helpers/archive';
import { simWriter } from '../helpers/sim-writer';

const ENV = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', OWNER_GOOGLE_SUB: 'owner' };
const DOC = 'archive-doc';

describe('reading the command line', () => {
  it('defaults to a dry run on the first tab', () => {
    expect(parseArgs(['--doc', DOC])).toEqual({ doc: DOC, apply: false, drop: [], only: undefined, tab: 0, root: undefined, undo: undefined, force: false, report: undefined, port: 8765 });
  });
  it('reads every option, in both forms', () => {
    expect(parseArgs(['--doc=x', '--apply', '--drop=table,image', '--only', '2026-08,2026-09', '--tab', '2', '--root=r1', '--force', '--report', 'out.txt', '--port=9000'])).toMatchObject({
      doc: 'x', apply: true, drop: ['table', 'image'], only: ['2026-08', '2026-09'], tab: 2, root: 'r1', force: true, report: 'out.txt', port: 9000,
    });
    expect(parseArgs(['--undo', '2026-08'])).toMatchObject({ undo: '2026-08' });
  });
  it('refuses what it does not understand', () => {
    expect(() => parseArgs([])).toThrow(/--doc/);
    expect(() => parseArgs(['--doc', DOC, '--nope'])).toThrow(/--nope/);
    expect(() => parseArgs(['--doc', DOC, '--only', '2026-8'])).toThrow(/YYYY-MM/);
    expect(() => parseArgs(['--doc', DOC, '--tab', 'x'])).toThrow(/--tab/);
    expect(() => parseArgs(['--undo', 'soon'])).toThrow(/YYYY-MM/);
  });
});

async function setup(items: Parameters<typeof body>[0] = [para('Fictional intro.'), marker('2026-09-02'), para('Two.'), marker('2026-08-01'), para('One.')], o: { withRoot?: boolean } = {}) {
  const store = createFakeJournalStore();
  const { rootFolderId } = o.withRoot === false ? { rootFolderId: '' } : await bootstrapJournal(store, { timezone: 'Europe/Stockholm' });
  const writer = simWriter(store);
  const out: string[] = [];
  const signIns: boolean[] = [];
  const reads: string[] = [];
  const deps: CliDeps = {
    env: ENV,
    out: (l) => void out.push(l),
    signIn: async (a) => (signIns.push(a.write), { accessToken: async () => 'at' }),
    archiveReader: () => ({ getDocument: async (id, tab) => (reads.push(`${id}:${tab ?? 0}`), { body: body(items), lists, tabCount: 1 }) }),
    store: () => store,
    writer: () => writer,
    writeFile: async () => {},
    now: () => new Date('2026-12-12T10:00:00Z'),
  };
  return { store, rootFolderId, writer, out, deps, signIns, reads };
}

describe('the settings file (FR-A16)', () => {
  it('takes --env-file out of the arguments, with the path after it or after an equals sign', () => {
    expect(extractEnvFile(['--env-file', 'import.env', '--doc', 'x'])).toEqual({ argv: ['--doc', 'x'], envFile: 'import.env' });
    expect(extractEnvFile(['--doc', 'x', '--env-file=import.env'])).toEqual({ argv: ['--doc', 'x'], envFile: 'import.env' });
  });
  it('leaves the arguments alone when there is none', () => {
    expect(extractEnvFile(['--doc', 'x', '--apply'])).toEqual({ argv: ['--doc', 'x', '--apply'], envFile: undefined });
  });
  it('says so when it is given without a path', () => {
    expect(() => extractEnvFile(['--doc', 'x', '--env-file'])).toThrow(/--env-file needs a path/);
    expect(() => extractEnvFile(['--env-file='])).toThrow(/--env-file needs a path/);
  });
});

describe('the import command (FR-A02, FR-A09)', () => {
  it('writes nothing and says why when the account that signed in is not the owner (FR-A11)', async () => {
    const s = await setup();
    s.deps.signIn = async () => {
      throw new Error('That Google account is not the journal owner.');
    };
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(1);
    expect(s.writer.calls).toEqual([]);
    expect(s.reads).toEqual([]);
    expect(s.out.join('\n')).toContain('not the journal owner');
  });

  it('does a dry run by default: signs in read-only, prints the report, and writes nothing', async () => {
    const s = await setup();
    expect(await runImportCli(['--doc', DOC], s.deps)).toBe(0);
    expect(s.signIns).toEqual([false]);
    expect(s.writer.calls).toEqual([]);
    expect(s.out.join('\n')).toContain('2026-09 September: 1 days');
    expect(s.out.join('\n')).toMatch(/dry run/i);
    expect(s.out.join('\n')).not.toMatch(/Fictional|Two\.|One\./);
  });

  it('writes the months with --apply, signing in with write access', async () => {
    const s = await setup();
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(0);
    expect(s.signIns).toEqual([true]);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([8, 9]);
    expect(s.out.join('\n')).toContain('2026-08 August: created');
  });

  it('with --apply, refuses and writes nothing while there is something to decide about', async () => {
    const s = await setup([marker('2026-09-02'), table(), para('Two.')]);
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(1);
    expect(s.writer.calls).toEqual([]);
    expect(s.out.join('\n')).toContain('--drop=table');
    expect(await runImportCli(['--doc', DOC, '--apply', '--drop=table'], s.deps)).toBe(0);
  });

  it('tries one month with --only, and removes it with --undo', async () => {
    const s = await setup();
    await runImportCli(['--doc', DOC, '--apply', '--only', '2026-08'], s.deps);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([8]);
    expect(await runImportCli(['--undo', '2026-08'], s.deps)).toBe(0);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months).toEqual([]);
    expect(s.reads).toHaveLength(1); // undo does not read the archive
  });

  it('stops with a non-zero code when a month cannot be finished', async () => {
    const s = await setup();
    s.deps.writer = () => simWriter(s.store, { failOnBatch: 1 });
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(1);
    expect(s.out.join('\n')).toMatch(/stopped/i);
  });

  it('asks for --only months that exist', async () => {
    const s = await setup();
    expect(await runImportCli(['--doc', DOC, '--apply', '--only', '2020-01'], s.deps)).toBe(1);
    expect(s.out.join('\n')).toContain('2020-01');
  });

  it('says what to do when the journal folder cannot be found, and accepts --root', async () => {
    const s = await setup(undefined, { withRoot: false });
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(1);
    expect(s.out.join('\n')).toMatch(/--root/);
    const root = (await bootstrapJournal(s.store, { timezone: 'Europe/Stockholm' })).rootFolderId;
    expect(await runImportCli(['--doc', DOC, '--apply', '--root', root], s.deps)).toBe(0);
  });

  it('finds the journal folder by its name when --root is not given', async () => {
    const s = await setup();
    s.store.seedChild('root', { id: 'other', name: 'Something else', kind: 'folder' });
    expect(await runImportCli(['--doc', DOC, '--apply'], s.deps)).toBe(0);
  });

  it('reports a missing setting, and a sign-in that fails, in words', async () => {
    const s = await setup();
    s.deps.env = { GOOGLE_CLIENT_ID: 'id' };
    expect(await runImportCli(['--doc', DOC], s.deps)).toBe(1);
    expect(s.out.join('\n')).toMatch(/GOOGLE_CLIENT_SECRET|OWNER_GOOGLE_SUB/);
    s.deps.env = ENV;
    s.deps.signIn = async () => {
      throw new Error('the signed-in Google account is not the owner');
    };
    s.out.length = 0;
    expect(await runImportCli(['--doc', DOC], s.deps)).toBe(1);
    expect(s.out.join('\n')).toMatch(/not the owner/);
  });

  it('saves the report to a file when asked, with the same content-free lines', async () => {
    const s = await setup();
    let saved = '';
    s.deps.writeFile = async (_p, text) => void (saved = text);
    await runImportCli(['--doc', DOC, '--report', 'r.txt'], s.deps);
    expect(saved).toContain('2026-09 September');
    expect(saved).not.toMatch(/Fictional|Two\./);
  });

  it('makes sure the journal root has a valid manifest before writing or undoing, rebuilding a missing one as the app does (FR-A17)', async () => {
    const s = await setup();
    s.store.deleteManifest(s.rootFolderId);
    expect(await runImportCli(['--doc', DOC, '--apply', '--only', '2026-08'], s.deps)).toBe(0);
    expect((await loadManifest(s.store, s.rootFolderId)).years[0]!.months.map((m) => m.month)).toEqual([8]);

    // A rebuilt manifest finds the month by its folder, but cannot vouch for it, so undo asks for --force.
    s.store.deleteManifest(s.rootFolderId);
    expect(await runImportCli(['--undo', '2026-08'], s.deps)).toBe(1);
    expect(s.out.join('\n')).toMatch(/--force/);
    expect(await runImportCli(['--undo', '2026-08', '--force'], s.deps)).toBe(0);
  });
});
