import { randomUUID } from 'node:crypto';
import { ProviderError, RevisionConflict } from '../errors';
import { bodyFromBlocks, paragraphsFor, reindex, type DocsBody, type StructuralElement } from '../journal/docs-model';
import type { InsertPlan, JournalStore } from '../journal/store';

interface Doc {
  body: DocsBody;
  revision: number;
  namedRanges: Set<string>;
  /** null: Google did not say who made the last change. */
  lastModifiedByOwner: boolean | null;
  writes: number;
  reads: number;
}

/** A paragraph that belongs to the entry of an operation, so the fake can say where its named range is after later edits. */
type Tagged = StructuralElement & { op?: string };

/** In-memory stand-in for Drive + Docs. Faults: `docs:lost-confirmation`, `docs:changed-by-other`, `docs:drops-write` (says yes, writes nothing), `docs:wrong-day` (the entry lands under another day's heading). Each of the last three happens once. */
export function createFakeJournalStore(opts: { faults?: string[]; slow?: boolean } = {}) {
  const faults = new Set(opts.faults ?? []);
  // `slow` models the network: every call yields before it acts, so work that is not serialised by
  // the caller can interleave (look up, then create, as Drive's API forces).
  const tick = () => (opts.slow ? new Promise<void>((r) => setImmediate(r)) : Promise.resolve());
  const docs = new Map<string, Doc>();
  const children: { parent: string; name: string; id: string; kind: 'folder' | 'document' }[] = [];
  const manifests = new Map<string, string>();
  const externallyChanged = new Set<string>();

  async function ensure(parent: string, name: string, kind: 'folder' | 'document') {
    const existing = children.find((c) => c.parent === parent && c.name === name && c.kind === kind);
    if (existing) return { id: existing.id, created: false };
    await tick(); // look up, then create: as Drive's API forces
    const id = `${kind === 'folder' ? 'folder' : 'doc'}-${randomUUID()}`;
    children.push({ parent, name, id, kind });
    if (kind === 'document') store.seedDocument(id, bodyFromBlocks([]));
    return { id, created: true };
  }

  const denied = new Set<string>();
  const get = (id: string) => {
    const d = docs.get(id);
    if (!d || denied.has(id)) throw new ProviderError('PERMISSION_DENIED');
    return d;
  };

  const store: JournalStore & {
    seedDocument(id: string, body: DocsBody): void;
    seedChild(parent: string, child: { id: string; name: string; kind: 'folder' | 'document' }): void;
    seedManifestRaw(rootId: string, text: string): void;
    simulateExternalEdit(id: string): void;
    /** Someone changed it and Google does not report who. */
    simulateEditByUnknown(id: string): void;
    /** A whole new body written by the owner (or by a tool acting for them): returns the revision that made. */
    ownerWrite(id: string, body: DocsBody): string;
    /** The owner deleted or trashed the document in Drive: it is no longer listed or readable. */
    deleteDocument(id: string): void;
    /** The document is still in its folder but this app can no longer read it. */
    denyAccess(id: string): void;
    /** The owner deleted a folder in Drive: it and everything in it are gone. */
    deleteFolder(id: string): void;
    deleteManifest(rootId: string): void;
    writeCount(id: string): number;
    readCount(id: string): number;
    peekRevision(id: string): string;
  } = {
    seedDocument(id, body) {
      docs.set(id, { body, revision: 1, namedRanges: new Set(), lastModifiedByOwner: true, writes: 0, reads: 0 });
    },
    seedChild(parent, child) {
      children.push({ parent, ...child });
      if (child.kind === 'document') store.seedDocument(child.id, bodyFromBlocks([]));
    },
    ownerWrite(id, body) {
      const d = get(id);
      d.body = body;
      d.revision++;
      d.writes++;
      d.lastModifiedByOwner = true;
      return `rev-${d.revision}`;
    },
    deleteDocument(id) {
      docs.delete(id);
      const at = children.findIndex((c) => c.id === id);
      if (at >= 0) children.splice(at, 1);
    },
    denyAccess(id) {
      denied.add(id);
    },
    simulateExternalEdit(id) {
      const d = get(id);
      d.revision++;
      d.lastModifiedByOwner = false;
    },
    simulateEditByUnknown(id) {
      const d = get(id);
      d.revision++;
      d.lastModifiedByOwner = null;
    },
    deleteFolder(id) {
      for (let i = children.length - 1; i >= 0; i--) {
        const c = children[i]!;
        if (c.id === id || c.parent === id) {
          docs.delete(c.id);
          children.splice(i, 1);
        }
      }
    },
    seedManifestRaw: (rootId, text) => void manifests.set(rootId, text),
    deleteManifest: (rootId) => void manifests.delete(rootId),
    writeCount: (id) => get(id).writes,
    readCount: (id) => get(id).reads,
    peekRevision: (id) => `rev-${get(id).revision}`,

    async readDocument(id) {
      await tick();
      const d = get(id);
      // Another account edits the document once, after the app's first write to it (V10).
      if (faults.has('docs:changed-by-other') && d.writes > 0 && !externallyChanged.has(id)) {
        externallyChanged.add(id);
        d.revision++;
        d.lastModifiedByOwner = false;
      }
      d.reads++;
      const spans: Record<string, { startIndex: number; endIndex: number }[]> = {};
      for (const name of d.namedRanges) {
        const own = (d.body.content as Tagged[]).filter((el) => el.op === name && el.paragraph);
        // A range whose text is gone is gone too, as in Docs.
        if (own.length) spans[name] = [{ startIndex: Math.min(...own.map((el) => el.startIndex!)), endIndex: Math.max(...own.map((el) => el.endIndex)) }];
      }
      return { revisionId: `rev-${d.revision}`, body: structuredClone(d.body), namedRanges: Object.keys(spans), namedRangeSpans: spans };
    },

    async applyInsert(id, requiredRevisionId, plan: InsertPlan) {
      await tick();
      const d = get(id);
      if (requiredRevisionId !== `rev-${d.revision}`) throw new RevisionConflict();
      if (faults.delete('docs:drops-write')) {
        d.revision++;
        d.writes++;
        return { revisionId: `rev-${d.revision}` };
      }
      const content = [...d.body.content];
      let fresh: Tagged[];
      if (plan.afterText) {
        // As Docs does it: the first inserted newline ends the final paragraph and the document's own
        // final newline is left behind as the new, empty final paragraph.
        const final = content.at(-1);
        if (!final?.paragraph || plan.index !== final.endIndex - 1) throw new Error('an after-text insert goes at the end of the final paragraph');
        if (plan.blocks[0]?.kind !== 'blank') throw new Error('an after-text insert starts with the newline that ends the paragraph');
        fresh = paragraphsFor([...plan.blocks.slice(1), { kind: 'blank' }]);
        content.push(...fresh);
      } else {
        const at = content.findIndex((el) => el.paragraph && el.startIndex === plan.index);
        if (at < 0) throw new Error(`insert index ${plan.index} is not a paragraph boundary`);
        fresh = paragraphsFor(plan.blocks);
        content.splice(at, 0, ...fresh);
      }
      const offset = plan.afterText ? 1 : 0;
      const { name, fromBlock, toBlock } = plan.operationRange;
      for (let i = fromBlock; i < toBlock; i++) if (fresh[i - offset]) fresh[i - offset]!.op = name;
      if (faults.delete('docs:wrong-day')) {
        // The entry lands under a heading for another day.
        const first = content.indexOf(fresh[fromBlock - offset]!);
        for (let k = first - 1; k >= 0; k--) {
          const chip = content[k]!.paragraph?.elements.find((e) => e.dateElement)?.dateElement;
          if (chip) {
            chip.dateElementProperties.timestamp = '2000-01-01T12:00:00Z';
            break;
          }
        }
      }
      d.body = { content: reindex(content) };
      d.namedRanges.add(name);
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
      return ensure(parentId, name, 'folder');
    },

    async ensureMonthlyDocument(folderId, title) {
      return ensure(folderId, title, 'document');
    },

    async listChildren(folderId) {
      return children.filter((c) => c.parent === folderId).map(({ id, name, kind }) => ({ id, name, kind }));
    },

    async readManifest(rootId) {
      await tick();
      const raw = manifests.get(rootId);
      if (raw === undefined) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    },

    async writeManifest(rootId, manifest) {
      await tick();
      manifests.set(rootId, JSON.stringify(manifest, null, 2));
    },
  };
  return store;
}

export type FakeJournalStore = ReturnType<typeof createFakeJournalStore>;
