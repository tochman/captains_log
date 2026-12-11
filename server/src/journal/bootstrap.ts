import type { Clock } from '../clock';
import { ProviderError } from '../errors';
import type { GoogleConnection } from '../auth/google-connection';
import type { JournalStore } from './store';
import { Manifest } from './manifest';
import { rebuildManifest } from './manifest-reconcile';

export const ROOT_FOLDER_NAME = "Captain's Log";

/**
 * Create (or reuse) the app-owned root folder and make sure it holds a valid manifest
 * (research.md §R1, US-0307). A missing or damaged manifest is rebuilt, never silently replaced
 * by an empty one (FR-031).
 */
export async function bootstrapJournal(
  store: JournalStore,
  o: { timezone: string; now?: Date; knownRootFolderId?: string | null },
) {
  const rootFolderId = o.knownRootFolderId ?? (await store.ensureFolder('root', ROOT_FOLDER_NAME)).id;
  if (!Manifest.safeParse(await store.readManifest(rootFolderId)).success) {
    const at = o.now ?? new Date();
    await rebuildManifest(store, rootFolderId, { timezone: o.timezone, now: () => at });
  }
  return { rootFolderId };
}

/** The journal root for the current Google connection; set up on first need (T065). */
export async function ensureJournalRoot(d: { journal: JournalStore; connection: GoogleConnection; timezone: string; now: Clock }) {
  if (d.connection.status() !== 'CONNECTED') throw new ProviderError('AUTH_REVOKED');
  const known = d.connection.knownRootFolderId();
  const { rootFolderId } = await bootstrapJournal(d.journal, { timezone: d.timezone, now: d.now(), knownRootFolderId: known });
  if (rootFolderId !== known) d.connection.setRootFolderId(rootFolderId);
  return rootFolderId;
}
