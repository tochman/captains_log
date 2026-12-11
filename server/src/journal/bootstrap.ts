import type { JournalStore } from './store';
import { newManifest, saveManifest } from './manifest';

export const ROOT_FOLDER_NAME = "Captain's Log";

/** Create (or reuse) the app-owned root folder and its manifest (research.md §R1, US-0307). */
export async function bootstrapJournal(
  store: JournalStore,
  o: { timezone: string; projectId: string; now?: Date },
) {
  const root = await store.ensureFolder('root', ROOT_FOLDER_NAME);
  if ((await store.readManifest(root.id)) === null) {
    await saveManifest(store, root.id, newManifest({ projectId: o.projectId, rootFolderId: root.id, timezone: o.timezone, now: o.now ?? new Date() }));
  }
  return { rootFolderId: root.id };
}
