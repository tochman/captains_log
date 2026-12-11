import { describe, it, expect } from 'vitest';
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
