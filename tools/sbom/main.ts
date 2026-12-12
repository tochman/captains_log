import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { run } from './run';

// The real ports for run(): files, git and the clock. Nothing else of the machine is available to the generator.
process.exitCode = await run(process.argv.slice(2), {
  read: (p) => readFileSync(p, 'utf8'),
  readBytes: (p) => readFileSync(p),
  write: (p, t) => {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, t);
  },
  remove: (p) => rmSync(p, { force: true }),
  git: (args, cwd) => {
    try {
      return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      return null;
    }
  },
  now: () => new Date(),
  log: (m) => console.error(m),
});
