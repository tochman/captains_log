import { describe, it, expect } from 'vitest';
import { canTransition, assertTransition, isTerminal } from '../../../src/pending/state-machine';
import { openDb } from '../../../src/db';
import { createPendingStore } from '../../../src/pending/store';
import { fakeClock } from '../../helpers/fake-clock';

const ID = '22222222-2222-4222-8222-222222222222';

describe('PendingItem.stage state machine (data-model.md)', () => {
  it('allows the happy path in order', () => {
    const path = ['AWAITING_TRANSCRIPTION', 'AWAITING_COMPOSITION', 'READY_FOR_REVIEW', 'AWAITING_SAVE', 'SAVED'] as const;
    for (let i = 0; i < path.length - 1; i++) expect(canTransition(path[i]!, path[i + 1]!)).toBe(true);
  });

  it('only allows approval (→ AWAITING_SAVE) from READY_FOR_REVIEW', () => {
    expect(canTransition('READY_FOR_REVIEW', 'AWAITING_SAVE')).toBe(true);
    expect(canTransition('AWAITING_COMPOSITION', 'AWAITING_SAVE')).toBe(false);
    expect(canTransition('AWAITING_TRANSCRIPTION', 'SAVED')).toBe(false);
  });

  it('lets every non-terminal stage be discarded or expire, and nothing leaves a terminal stage', () => {
    expect(canTransition('SAVE_NEEDS_ACTION', 'DISCARDED')).toBe(true);
    expect(canTransition('READY_FOR_REVIEW', 'EXPIRED')).toBe(true);
    for (const t of ['SAVED', 'DISCARDED', 'EXPIRED'] as const) {
      expect(isTerminal(t)).toBe(true);
      expect(canTransition(t, 'AWAITING_SAVE')).toBe(false);
    }
    expect(() => assertTransition('SAVED', 'AWAITING_SAVE')).toThrow(/SAVED → AWAITING_SAVE/);
  });

  it('store.setStage enforces transitions and updates stageChangedAt and attemptCount', () => {
    const clock = fakeClock('2026-12-11T10:00:00Z');
    const store = createPendingStore(openDb(':memory:'), clock.now, { graceDays: 7 });
    const created = store.create(ID);
    expect(created).toMatchObject({ id: ID, stage: 'AWAITING_TRANSCRIPTION', attemptCount: 0 });
    expect(created.remindAt).toBe('2027-01-03T10:00:00.000Z');
    expect(created.noticeAt).toBe('2027-01-10T10:00:00.000Z');
    expect(created.deleteAt).toBe('2027-01-17T10:00:00.000Z');
    store.patch(ID, { attemptCount: 3 });
    clock.advance(60_000);
    const moved = store.setStage(ID, 'AWAITING_COMPOSITION');
    expect(moved.stageChangedAt).toBe('2026-12-11T10:01:00.000Z');
    expect(moved.attemptCount).toBe(0);
    expect(() => store.setStage(ID, 'SAVED')).toThrow();
    expect(store.create(ID).stage).toBe('AWAITING_COMPOSITION'); // idempotent
    expect(store.get('33333333-3333-4333-8333-333333333333')).toBeNull();
  });
});

describe('pending store edge cases', () => {
  it('patch with no fields returns the item; unknown ids throw', () => {
    const store = createPendingStore(openDb(':memory:'), () => new Date('2026-12-11T10:00:00Z'), { graceDays: 7 });
    store.create(ID);
    expect(store.patch(ID, {}).id).toBe(ID);
    expect(store.patch(ID, { lastFailure: null }).lastFailure).toBeNull();
    expect(() => store.patch('33333333-3333-4333-8333-333333333333', { attemptCount: 1 })).toThrow(/not found/);
  });
});
