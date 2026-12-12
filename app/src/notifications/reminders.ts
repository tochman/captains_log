import type { PendingListItem } from '@captains-log/shared';

/** The subset of @capacitor/local-notifications used here. */
export interface LocalNotificationsPort {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  schedule(o: { notifications: { id: number; title: string; body: string; schedule: { at: Date }; isExactNotification?: boolean }[] }): Promise<unknown>;
  cancel(o: { notifications: { id: number }[] }): Promise<unknown>;
}

type Kind = 'remind' | 'notice';
const DAY = 86_400_000;

/** Stable 31-bit id per item and kind: 28 bits of the UUID, shifted, plus the kind bit. */
export const notificationId = (itemId: string, kind: Kind) =>
  parseInt(itemId.replace(/-/g, '').slice(0, 7), 16) * 2 + (kind === 'notice' ? 1 : 0);

/**
 * Schedule day-23 and day-30 device notifications for pending items, and cancel those of
 * resolved items. Text is content-free. Permission is requested when the first item appears.
 */
export async function syncReminders(items: PendingListItem[], ln: LocalNotificationsPort, now = new Date()) {
  let { display } = await ln.checkPermissions();
  if (display !== 'granted' && display !== 'denied' && items.length) ({ display } = await ln.requestPermissions());
  if (display !== 'granted') return { enabled: display !== 'denied' };

  const wanted = items.flatMap((item) => {
    const graceDays = Math.round((Date.parse(item.deleteAt) - Date.parse(item.noticeAt)) / DAY);
    return [
      { id: notificationId(item.id, 'remind'), at: new Date(item.remindAt), body: 'A journal entry is waiting for you.' },
      { id: notificationId(item.id, 'notice'), at: new Date(item.noticeAt), body: `A waiting journal entry will be deleted in ${graceDays} days.` },
    ];
  });
  const scheduled = new Set((await ln.getPending()).notifications.map((n) => n.id));
  const wantedIds = new Set(wanted.map((w) => w.id));

  const stale = [...scheduled].filter((id) => !wantedIds.has(id));
  if (stale.length) await ln.cancel({ notifications: stale.map((id) => ({ id })) });
  const fresh = wanted.filter((w) => !scheduled.has(w.id) && w.at > now);
  if (fresh.length) {
    await ln.schedule({ notifications: fresh.map((w) => ({
        id: w.id,
        title: "Captain's Log",
        body: w.body,
        schedule: { at: w.at },
        // Day-level reminders: inexact is enough, and exact would send the owner to Android's
        // "Alarms & reminders" settings on Android 12+.
        isExactNotification: false,
      })) });
  }
  return { enabled: true };
}
