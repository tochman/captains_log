import { randomUUID } from 'node:crypto';
import { ProviderError, RevisionConflict } from '../errors';
import { bodyFromBlocks, paragraphsFor, reindex, type DocsBody } from '../journal/docs-model';
import type { InsertPlan, JournalStore } from '../journal/store';

interface Doc {
  body: DocsBody;
  revision: number;
  namedRanges: Set<string>;
  lastModifiedByOwner: boolean;
  writes: number;
}

/** In-memory stand-in for Drive + Docs. Faults: `docs:lost-confirmation`, `docs:changed-by-other`. */
export function createFakeJournalStore(opts: { faults?: string[] } = {}) {
  const faults = new Set(opts.faults ?? []);
  const docs = new Map<string, Doc>();
  const folders = new Map<string, string>(); // `${parent}/${name}` -> id
  const manifests = new Map<string, string>();
  const externallyChanged = new Set<string>();

  const get = (id: string) => {
    const d = docs.get(id);
    if (!d) throw new ProviderError('PERMISSION_DENIED');
    return d;
  };

  const store: JournalStore & {
    seedDocument(id: string, body: DocsBody): void;
    writeCount(id: string): number;
    peekRevision(id: string): string;
  } = {
    seedDocument(id, body) {
      docs.set(id, { body, revision: 1, namedRanges: new Set(), lastModifiedByOwner: true, writes: 0 });
    },
    writeCount: (id) => get(id).writes,
    peekRevision: (id) => `rev-${get(id).revision}`,

    async readDocument(id) {
      const d = get(id);
      if (faults.has('docs:changed-by-other') && !externallyChanged.has(id)) {
        externallyChanged.add(id);
        d.revision++;
        d.lastModifiedByOwner = false;
      }
      return { revisionId: `rev-${d.revision}`, body: structuredClone(d.body), namedRanges: [...d.namedRanges] };
    },

    async applyInsert(id, requiredRevisionId, plan: InsertPlan) {
      const d = get(id);
      if (requiredRevisionId !== `rev-${d.revision}`) throw new RevisionConflict();
      const at = d.body.content.findIndex((el) => el.paragraph && el.startIndex === plan.index);
      if (at < 0) throw new Error(`insert index ${plan.index} is not a paragraph boundary`);
      const content = [...d.body.content];
      content.splice(at, 0, ...paragraphsFor(plan.blocks));
      d.body = { content: reindex(content) };
      d.namedRanges.add(plan.operationRange.name);
      d.revision++;
      d.writes++;
      d.lastModifiedByOwner = true;
      if (faults.delete('docs:lost-confirmation')) throw new ProviderError('TRANSIENT');
      return { revisionId: `rev-${d.revision}` };
    },

    async getRevisionMetadata(id) {
      return { modifiedTime: new Date().toISOString(), modifiedByOwner: get(id).lastModifiedByOwner };
    },

    async ensureFolder(parentId, name) {
      const key = `${parentId}/${name}`;
      const existing = folders.get(key);
      if (existing) return { id: existing, created: false };
      const id = `folder-${randomUUID()}`;
      folders.set(key, id);
      return { id, created: true };
    },

    async ensureMonthlyDocument(folderId, title) {
      const key = `${folderId}/${title}`;
      const existing = folders.get(key);
      if (existing) return { id: existing, created: false };
      const id = `doc-${randomUUID()}`;
      folders.set(key, id);
      store.seedDocument(id, bodyFromBlocks([]));
      return { id, created: true };
    },

    async readManifest(rootId) {
      const raw = manifests.get(rootId);
      return raw === undefined ? null : JSON.parse(raw);
    },

    async writeManifest(rootId, manifest) {
      manifests.set(rootId, JSON.stringify(manifest, null, 2));
    },
  };
  return store;
}

export type FakeJournalStore = ReturnType<typeof createFakeJournalStore>;
