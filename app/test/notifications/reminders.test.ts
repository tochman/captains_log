import { describe, it, expect, vi } from 'vitest';
import { syncReminders, notificationId } from '../../src/notifications/reminders';

const NOW = new Date('2026-12-11T10:00:00Z');
const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  stage: 'COMPOSITION_NEEDS_ACTION' as const,
  createdAt: '2026-12-11T10:00:00.000Z',
  lastFailure: 'QUOTA_EXHAUSTED' as const,
  action: 'RETRY_LATER' as const,
  remindDue: null,
  remindAt: '2027-01-03T10:00:00.000Z',
  noticeAt: '2027-01-10T10:00:00.000Z',
  deleteAt: '2027-01-17T10:00:00.000Z',
  ...over,
});
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function fakeLn(permission: 'granted' | 'denied' | 'prompt', pending: number[] = []) {
  return {
    checkPermissions: vi.fn(async () => ({ display: permission })),
    requestPermissions: vi.fn(async () => ({ display: permission === 'prompt' ? ('granted' as const) : permission })),
    getPending: vi.fn(async () => ({ notifications: pending.map((id) => ({ id })) })),
    schedule: vi.fn<(o: { notifications: { id: number; title: string; body: string; schedule: { at: Date }; isExactNotification?: boolean }[] }) => Promise<void>>(async () => {}),
    cancel: vi.fn<(o: { notifications: { id: number }[] }) => Promise<void>>(async () => {}),
  };
}

describe('device reminders (research.md § Reminder delivery)', () => {
  it('schedules content-free notifications at remindAt and noticeAt', async () => {
    const ln = fakeLn('granted');
    expect(await syncReminders([item(A)], ln, NOW)).toEqual({ enabled: true });
    const sent = ln.schedule.mock.calls[0]![0].notifications;
    expect(sent.map((n) => [n.id, n.schedule.at.toISOString()])).toEqual([
      [notificationId(A, 'remind'), '2027-01-03T10:00:00.000Z'],
      [notificationId(A, 'notice'), '2027-01-10T10:00:00.000Z'],
    ]);
    expect(sent[0]!.body).toBe('A journal entry is waiting for you.');
    expect(sent[1]!.body).toBe('A waiting journal entry will be deleted in 7 days.');
  });

  it('schedules day-level reminders as inexact, so Android never sends the owner to the "Alarms & reminders" settings (found on a tablet, 2026-12-12)', async () => {
    const ln = fakeLn('granted');
    await syncReminders([item(A)], ln, NOW);
    expect(ln.schedule.mock.calls[0]![0].notifications.every((n) => n.isExactNotification === false)).toBe(true);
  });

  it('does not reschedule existing ones, skips past times, and cancels resolved items', async () => {
    const stale = notificationId(B, 'remind');
    const ln = fakeLn('granted', [notificationId(A, 'remind'), stale]);
    await syncReminders([item(A, { noticeAt: '2026-12-01T00:00:00.000Z' })], ln, NOW);
    expect(ln.schedule).not.toHaveBeenCalled();
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: stale }] });
  });

  it('asks for permission only when the first pending item appears', async () => {
    const none = fakeLn('prompt');
    await syncReminders([], none, NOW);
    expect(none.requestPermissions).not.toHaveBeenCalled();
    const some = fakeLn('prompt');
    expect(await syncReminders([item(A)], some, NOW)).toEqual({ enabled: true });
    expect(some.requestPermissions).toHaveBeenCalledOnce();
  });

  it('reports reminders off when permission is denied, and schedules nothing', async () => {
    const ln = fakeLn('denied');
    expect(await syncReminders([item(A)], ln, NOW)).toEqual({ enabled: false });
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it('notification ids are stable 31-bit integers, distinct per kind', () => {
    expect(notificationId(A, 'remind')).toBe(notificationId(A, 'remind'));
    expect(notificationId(A, 'remind')).not.toBe(notificationId(A, 'notice'));
    expect(notificationId('ffffffff-ffff-4fff-bfff-ffffffffffff', 'notice')).toBeLessThan(2 ** 31);
  });
});
