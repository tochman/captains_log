import { bodyFromBlocks, type Block } from '../../src/journal/docs-model';
import type { createFakeJournalStore } from '../../src/google/fake-store';
import { createSimDoc } from './docs-sim';

type Store = ReturnType<typeof createFakeJournalStore>;

/**
 * A month writer for tests: applies the requests to a simulated Google Doc and puts the result in
 * the fake store, so the import's own read-back sees what Docs would have.
 */
export function simWriter(store: Store, o: { failOnBatch?: number; corrupt?: boolean } = {}) {
  const docs = new Map<string, ReturnType<typeof createSimDoc>>();
  const calls: { id: string; requests: number }[] = [];
  const trashed: string[] = [];
  let batches = 0;
  return {
    calls,
    trashed,
    async batchUpdate(id: string, requests: object[]) {
      batches++;
      if (o.failOnBatch === batches) throw Object.assign(new Error('Docs unavailable'), { kind: 'TRANSIENT' });
      const sim = docs.get(id) ?? createSimDoc();
      docs.set(id, sim);
      calls.push({ id, requests: requests.length });
      sim.apply(requests);
      const paragraphs = sim.paragraphs().slice(0, -1); // the last one is the document's own closing newline
      const blocks: Block[] = paragraphs.map((p) =>
        p.chip ? { kind: 'date', date: p.chip, chip: { dateFormat: 'DATE_FORMAT_MONTH_DAY_YEAR_ABBREVIATED', locale: 'en' } } : p.runs.length === 0 ? { kind: 'blank' } : { kind: 'text', text: p.runs.map((r) => r.text).join('') },
      );
      if (o.corrupt) blocks.splice(2, 1); // a paragraph goes missing
      return { revisionId: store.ownerWrite(id, bodyFromBlocks(blocks)) };
    },
    async trash(id: string) {
      trashed.push(id);
      store.deleteDocument(id);
    },
  };
}
