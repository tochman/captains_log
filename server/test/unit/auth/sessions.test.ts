import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../../../src/db';
import { createSessionStore } from '../../../src/auth/sessions';
import { fakeClock } from '../../helpers/fake-clock';

const DAY = 86_400_000;

function setup() {
  const clock = fakeClock('2026-12-11T10:00:00Z');
  const db = openDb(':memory:');
  return { clock, db, sessions: createSessionStore(db, clock.now) };
}

describe('sessions', () => {
  it('keeps the owner display name with the session, and drops it on sign-out', () => {
    const { db, sessions } = setup();
    const { token } = sessions.create('Fictional Owner');
    expect(sessions.verify(token)).toMatchObject({ displayName: 'Fictional Owner' });
    expect(sessions.verify(sessions.create().token)).toMatchObject({ displayName: null });
    sessions.revoke(token);
    expect(JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain('Fictional Owner');
  });

  it('adds the display name column to a database created before it existed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cl-db-'));
    const path = join(dir, 'old.db');
    const old = new Database(path);
    old.exec('CREATE TABLE sessions (id_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, absolute_expires_at TEXT NOT NULL)');
    old.close();
    const db = openDb(path);
    const sessions = createSessionStore(db, fakeClock('2026-12-11T10:00:00Z').now);
    expect(sessions.verify(sessions.create('Fictional Owner').token)).toMatchObject({ displayName: 'Fictional Owner' });
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('stores only a hash of the token', () => {
    const { db, sessions } = setup();
    const { token } = sessions.create();
    const rows = db.prepare('SELECT * FROM sessions').all();
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(sessions.verify(token)).not.toBeNull();
  });

  it('expires after 30 idle days and slides on use', () => {
    const { clock, sessions } = setup();
    const { token } = sessions.create();
    clock.advance(29 * DAY);
    expect(sessions.verify(token)).not.toBeNull();
    clock.advance(29 * DAY);
    expect(sessions.verify(token)).not.toBeNull();
    clock.advance(31 * DAY);
    expect(sessions.verify(token)).toBeNull();
  });

  it('expires 90 days after creation even when active', () => {
    const { clock, sessions } = setup();
    const { token } = sessions.create();
    for (let i = 0; i < 4; i++) {
      clock.advance(20 * DAY);
      expect(sessions.verify(token)).not.toBeNull();
    }
    clock.advance(11 * DAY);
    expect(sessions.verify(token)).toBeNull();
  });

  it('revokes on sign-out and rejects unknown tokens', () => {
    const { sessions } = setup();
    const { token } = sessions.create();
    sessions.revoke(token);
    expect(sessions.verify(token)).toBeNull();
    expect(sessions.verify('nope')).toBeNull();
    expect(sessions.verify(undefined)).toBeNull();
  });
});
