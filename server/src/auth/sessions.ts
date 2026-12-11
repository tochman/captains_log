import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db';
import type { Clock } from '../clock';

const DAY = 86_400_000;
const IDLE_MS = 30 * DAY;
const ABSOLUTE_MS = 90 * DAY;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Session.idHash / createdAt / lastSeenAt / absoluteExpiresAt (data-model.md). */
export function createSessionStore(db: Db, now: Clock) {
  return {
    create() {
      const token = randomBytes(32).toString('base64url');
      const t = now();
      db.prepare(
        'INSERT INTO sessions (id_hash, created_at, last_seen_at, absolute_expires_at) VALUES (?, ?, ?, ?)',
      ).run(hash(token), t.toISOString(), t.toISOString(), new Date(t.getTime() + ABSOLUTE_MS).toISOString());
      return { token };
    },
    verify(token: string | undefined) {
      if (!token) return null;
      const id = hash(token);
      const row = db.prepare('SELECT * FROM sessions WHERE id_hash = ?').get(id) as
        | { last_seen_at: string; absolute_expires_at: string }
        | undefined;
      if (!row) return null;
      const t = now().getTime();
      if (t - Date.parse(row.last_seen_at) > IDLE_MS || t > Date.parse(row.absolute_expires_at)) {
        db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(id);
        return null;
      }
      db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?').run(now().toISOString(), id);
      return { idHash: id };
    },
    revoke(token: string) {
      db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(hash(token));
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;
