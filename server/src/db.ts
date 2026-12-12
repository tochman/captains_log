import Database from 'better-sqlite3';
import { PENDING_STAGES, FAILURE_KINDS } from '@captains-log/shared';

const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(', ');

// Operational state only (constitution V). Journal content lives in Google Docs.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS pending_items (
  id TEXT PRIMARY KEY,
  stage TEXT NOT NULL CHECK (stage IN (${list(PENDING_STAGES)})),
  created_at TEXT NOT NULL,
  stage_changed_at TEXT NOT NULL,
  remind_at TEXT NOT NULL,
  notice_at TEXT NOT NULL,
  delete_at TEXT NOT NULL,
  reminder_shown_at TEXT,
  notice_shown_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at TEXT,
  attempt_lease_until TEXT,
  last_failure TEXT CHECK (last_failure IS NULL OR last_failure IN (${list(FAILURE_KINDS)})),
  approved_at TEXT,
  save_date TEXT,
  target_document_id TEXT,
  saved_revision_id TEXT,
  transcribed_by TEXT NOT NULL DEFAULT 'CLOUD' CHECK (transcribed_by IN ('PHONE', 'CLOUD')),
  date_reading TEXT
);
CREATE TABLE IF NOT EXISTS retained_blobs (
  pending_item_id TEXT NOT NULL REFERENCES pending_items(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('AUDIO', 'TRANSCRIPT', 'COMPOSED', 'APPROVED')),
  path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  UNIQUE (pending_item_id, kind)
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,
  display_name TEXT
);
CREATE TABLE IF NOT EXISTS google_connection (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL CHECK (status IN ('NOT_CONNECTED', 'CONNECTED', 'EXPIRED', 'REVOKED')),
  refresh_token_enc BLOB,
  granted_scopes TEXT,
  connected_at TEXT,
  root_folder_id TEXT
);
INSERT OR IGNORE INTO google_connection (id, status) VALUES (1, 'NOT_CONNECTED');
CREATE TABLE IF NOT EXISTS document_trust (
  document_id TEXT PRIMARY KEY,
  flagged INTEGER NOT NULL DEFAULT 0 CHECK (flagged IN (0, 1)),
  flagged_at TEXT,
  observed_revision_id TEXT,
  modified_time TEXT,
  modified_by_owner INTEGER CHECK (modified_by_owner IS NULL OR modified_by_owner IN (0, 1)),
  acknowledged_at TEXT
);
`;

export function openDb(path: string) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  // Databases created before sessions kept the owner's display name (header, 2026-12-11).
  const columns = db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[];
  if (!columns.some((c) => c.name === 'display_name')) db.exec('ALTER TABLE sessions ADD COLUMN display_name TEXT');
  // Databases created before the phone could transcribe (spec 007): every earlier entry was the cloud's.
  const items = db.prepare('PRAGMA table_info(pending_items)').all() as { name: string }[];
  if (!items.some((c) => c.name === 'transcribed_by')) {
    db.exec("ALTER TABLE pending_items ADD COLUMN transcribed_by TEXT NOT NULL DEFAULT 'CLOUD' CHECK (transcribed_by IN ('PHONE', 'CLOUD'))");
  }
  // Databases created before an entry could be dated (spec 009): nothing was read from any earlier recording.
  if (!items.some((c) => c.name === 'date_reading')) db.exec('ALTER TABLE pending_items ADD COLUMN date_reading TEXT');
  return db;
}

export type Db = ReturnType<typeof openDb>;
