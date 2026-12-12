import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../../src/db';
import { createRevisionTrust } from '../../src/journal/revision-trust';

/** A real revision trust over a throwaway database, for tests that call `saveEntry` directly. */
export const newTrust = () => createRevisionTrust(openDb(join(mkdtempSync(join(tmpdir(), 'cl-trust-')), 's.sqlite')), () => new Date('2026-12-11T10:00:00Z'));
