// The command-line entry for the archive import (spec 004). The logic is in src/archive/cli.ts.
//   npm run import-archive -w server -- --doc <document id> [--apply] [--drop=kinds] [--only=YYYY-MM,...]
// Settings come from the environment (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OWNER_GOOGLE_SUB), or
// from a file named with --env-file <path>.
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createGoogleOAuthClient } from '../src/google/oauth-client';
import { createDocsStore } from '../src/google/docs-store';
import { createArchiveReader, createMonthWriter } from '../src/archive/docs-api';
import { signInOnThisComputer } from '../src/archive/login';
import { runImportCli } from '../src/archive/cli';

const argv = process.argv.slice(2);
const at = argv.findIndex((a) => a === '--env-file' || a.startsWith('--env-file='));
if (at >= 0) {
  const [flag, inline] = argv[at]!.split('=');
  const file = inline ?? argv[at + 1];
  argv.splice(at, flag === '--env-file' && inline === undefined ? 2 : 1);
  if (!file) {
    console.log('Error: --env-file needs a path');
    process.exit(1);
  }
  process.loadEnvFile(file);
}

const openBrowser = (url: string) =>
  new Promise<void>((resolve) => {
    const [cmd, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
    execFile(cmd!, args, () => {
      console.log(`If a browser did not open, go to:\n${url}`);
      resolve();
    });
  });

const code = await runImportCli(argv, {
  env: process.env,
  out: (line) => console.log(line),
  signIn: (o) => signInOnThisComputer({ oauth: createGoogleOAuthClient({ clientId: o.clientId, clientSecret: o.clientSecret, now: () => new Date() }), ownerSub: o.ownerSub, write: o.write, port: o.port, openBrowser, announce: (l) => console.log(l) }),
  archiveReader: (s) => createArchiveReader({ accessToken: s.accessToken }),
  store: (s) => createDocsStore({ accessToken: s.accessToken }),
  writer: (s) => createMonthWriter({ accessToken: s.accessToken }),
  writeFile: (path, text) => writeFile(path, text, 'utf8'),
  now: () => new Date(),
});
process.exit(code);
