/**
 * The "Turn on reminders" action (FR-034): ask for notification permission; if Android will not
 * ask again, open this app's settings page so the owner can allow them there; then check again
 * (the check also runs whenever the app returns to the front).
 */
export function createTurnOnReminders(d: {
  requestPermissions: () => Promise<{ display: string }>;
  /** Opens this app's page in the system settings; absent where there is none (a browser). */
  openSettings?: () => Promise<void>;
  refresh: () => Promise<void>;
}) {
  return async () => {
    const { display } = await d.requestPermissions();
    if (display !== 'granted') await d.openSettings?.();
    await d.refresh();
  };
}
