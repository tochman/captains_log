import { randomUUID } from 'node:crypto';
import type { Clock } from '../clock';
import { ProviderError } from '../errors';
import type { GoogleConnection } from '../auth/google-connection';
import type { JournalStore } from './store';
import { Manifest, newManifest, saveManifest } from './manifest';

export const ROOT_FOLDER_NAME = "Captain's Log";

/** Create (or reuse) the app-owned root folder and its manifest (research.md §R1, US-0307). */
export async function bootstrapJournal(
  store: JournalStore,
  o: { timezone: string; projectId?: string; now?: Date; knownRootFolderId?: string | null },
) {
  if (o.knownRootFolderId && Manifest.safeParse(await store.readManifest(o.knownRootFolderId)).success) {
    return { rootFolderId: o.knownRootFolderId };
  }
  const root = await store.ensureFolder('root', ROOT_FOLDER_NAME);
  if ((await store.readManifest(root.id)) === null) {
    await saveManifest(
      store,
      root.id,
      newManifest({ projectId: o.projectId ?? randomUUID(), rootFolderId: root.id, timezone: o.timezone, now: o.now ?? new Date() }),
    );
  }
  return { rootFolderId: root.id };
}

/** The journal root for the current Google connection; set up on first need (T065). */
export async function ensureJournalRoot(d: { journal: JournalStore; connection: GoogleConnection; timezone: string; now: Clock }) {
  if (d.connection.status() !== 'CONNECTED') throw new ProviderError('AUTH_REVOKED');
  const known = d.connection.knownRootFolderId();
  const { rootFolderId } = await bootstrapJournal(d.journal, { timezone: d.timezone, now: d.now(), knownRootFolderId: known });
  if (rootFolderId !== known) d.connection.setRootFolderId(rootFolderId);
  return rootFolderId;
}
