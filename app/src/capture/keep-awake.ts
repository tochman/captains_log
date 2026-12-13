export interface KeepAwakePlugin {
  set(options: { on: boolean }): Promise<void>;
}

/**
 * Asks the device to keep its screen on while a recording is in progress (US-0607). A failure never reaches the
 * recording: without this the screen may time out, the recording goes on, and nothing is lost.
 */
export function createKeepAwake(plugin: KeepAwakePlugin | null): (on: boolean) => void {
  return (on) => {
    try {
      void plugin?.set({ on }).catch(() => {});
    } catch {
      // The plugin is not there or refused: recording is unaffected.
    }
  };
}
