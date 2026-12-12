import { describe, it, expect } from 'vitest';
import { openDb } from '../../src/db';

const now = '2026-12-11T10:00:00.000Z';
function insertItem(db: ReturnType<typeof openDb>, stage: string, lastFailure: string | null = null) {
  db.prepare(
    `INSERT INTO pending_items (id, stage, created_at, stage_changed_at, remind_at, notice_at, delete_at, last_failure)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), stage, now, now, now, now, now, lastFailure);
}

describe('schema', () => {
  it('accepts valid enums', () => {
    const db = openDb(':memory:');
    expect(() => insertItem(db, 'AWAITING_TRANSCRIPTION', 'TRANSIENT')).not.toThrow();
  });

  it('rejects unknown PendingItem.stage and lastFailure values', () => {
    const db = openDb(':memory:');
    expect(() => insertItem(db, 'SOMETHING')).toThrow(/CHECK/);
    expect(() => insertItem(db, 'SAVED', 'OOPS')).toThrow(/CHECK/);
  });

  it('rejects unknown RetainedBlob.kind and duplicate (pendingItemId, kind)', () => {
    const db = openDb(':memory:');
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO pending_items (id, stage, created_at, stage_changed_at, remind_at, notice_at, delete_at) VALUES (?, 'AWAITING_TRANSCRIPTION', ?, ?, ?, ?, ?)`,
    ).run(id, now, now, now, now, now);
    const ins = db.prepare('INSERT INTO retained_blobs (pending_item_id, kind, path, size_bytes) VALUES (?, ?, ?, ?)');
    expect(() => ins.run(id, 'VIDEO', 'p', 1)).toThrow(/CHECK/);
    ins.run(id, 'AUDIO', 'p1', 1);
    expect(() => ins.run(id, 'AUDIO', 'p2', 1)).toThrow(/UNIQUE/);
  });

  it('rejects unknown GoogleConnection.status', () => {
    const db = openDb(':memory:');
    expect(() => db.prepare("UPDATE google_connection SET status = 'MAYBE'").run()).toThrow(/CHECK/);
    expect(db.prepare('SELECT status FROM google_connection').get()).toEqual({ status: 'NOT_CONNECTED' });
  });

  it('says who transcribed an item: cloud by default, and only the phone or the cloud (spec 007)', () => {
    const db = openDb(':memory:');
    insertItem(db, 'AWAITING_TRANSCRIPTION');
    expect(db.prepare('SELECT transcribed_by FROM pending_items').get()).toEqual({ transcribed_by: 'CLOUD' });
    expect(() => db.prepare("UPDATE pending_items SET transcribed_by = 'ROBOT'").run()).toThrow(/CHECK/);
    db.prepare("UPDATE pending_items SET transcribed_by = 'PHONE'").run();
  });

  it('adds that column to a database made before it existed, keeping its items', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const Database = (await import('better-sqlite3')).default;
    const path = join(mkdtempSync(join(tmpdir(), 'cl-db-')), 'old.sqlite');
    const old = new Database(path);
    old.exec(`CREATE TABLE pending_items (id TEXT PRIMARY KEY, stage TEXT NOT NULL, created_at TEXT NOT NULL, stage_changed_at TEXT NOT NULL, remind_at TEXT NOT NULL, notice_at TEXT NOT NULL, delete_at TEXT NOT NULL, reminder_shown_at TEXT, notice_shown_at TEXT, attempt_count INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT, attempt_lease_until TEXT, last_failure TEXT, approved_at TEXT, save_date TEXT, target_document_id TEXT, saved_revision_id TEXT);`);
    old.prepare("INSERT INTO pending_items (id, stage, created_at, stage_changed_at, remind_at, notice_at, delete_at) VALUES ('old-1', 'READY_FOR_REVIEW', ?, ?, ?, ?, ?)").run(now, now, now, now, now);
    old.close();
    const db = openDb(path);
    expect(db.prepare("SELECT id, transcribed_by FROM pending_items WHERE id = 'old-1'").get()).toEqual({ id: 'old-1', transcribed_by: 'CLOUD' });
  });

  it('adds the date reading to a database made before dated entries (spec 009), empty for every earlier entry', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const Database = (await import('better-sqlite3')).default;
    const path = join(mkdtempSync(join(tmpdir(), 'cl-db-')), 'old.sqlite');
    const old = new Database(path);
    old.exec(`CREATE TABLE pending_items (id TEXT PRIMARY KEY, stage TEXT NOT NULL, created_at TEXT NOT NULL, stage_changed_at TEXT NOT NULL, remind_at TEXT NOT NULL, notice_at TEXT NOT NULL, delete_at TEXT NOT NULL, reminder_shown_at TEXT, notice_shown_at TEXT, attempt_count INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT, attempt_lease_until TEXT, last_failure TEXT, approved_at TEXT, save_date TEXT, target_document_id TEXT, saved_revision_id TEXT, transcribed_by TEXT NOT NULL DEFAULT 'CLOUD');`);
    old.prepare("INSERT INTO pending_items (id, stage, created_at, stage_changed_at, remind_at, notice_at, delete_at) VALUES ('old-2', 'READY_FOR_REVIEW', ?, ?, ?, ?, ?)").run(now, now, now, now, now);
    old.close();
    const db = openDb(path);
    expect(db.prepare("SELECT id, date_reading FROM pending_items WHERE id = 'old-2'").get()).toEqual({ id: 'old-2', date_reading: null });
  });
});

