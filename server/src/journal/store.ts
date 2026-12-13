import type { Block, DocsBody } from './docs-model';

/**
 * What to insert, computed by the pure insertion planner and applied in one atomic batch.
 * `operationRange` marks the inserted entry (blocks [fromBlock, toBlock)) with the named range
 * `cl-op-<operationId>` used for reconciliation (research.md §R4).
 */
export interface InsertPlan {
  index: number;
  /**
   * `index` is the end of the final paragraph's text, and `blocks[0]` (a blank block) is the newline
   * that ends that paragraph. The paragraph itself is not touched, and the document's own final
   * newline stays last. Only used when the document's last paragraph has text.
   */
  afterText?: true;
  blocks: Block[];
  operationRange: { name: string; fromBlock: number; toBlock: number };
}

export interface NamedRangeSpan {
  startIndex: number;
  endIndex: number;
}

export interface ReadDocument {
  revisionId: string;
  body: DocsBody;
  namedRanges: string[];
  /** Where each named range is now, as Docs reports it (it follows the text when the document is edited). */
  namedRangeSpans: Record<string, NamedRangeSpan[]>;
}

/** Port over Google Drive + Docs (contracts/provider-ports.md § JournalStore). Errors: ProviderError | RevisionConflict. */
export interface JournalStore {
  readDocument(documentId: string): Promise<ReadDocument>;
  applyInsert(documentId: string, requiredRevisionId: string, plan: InsertPlan): Promise<{ revisionId: string }>;
  getRevisionMetadata(documentId: string): Promise<{ modifiedTime?: string; modifiedByOwner: boolean | null }>;
  ensureFolder(parentId: string, name: string): Promise<{ id: string; created: boolean }>;
  ensureMonthlyDocument(yearFolderId: string, title: string): Promise<{ id: string; created: boolean }>;
  /** Files and folders directly inside a folder that this app can see (drive.file: its own). */
  listChildren(folderId: string): Promise<{ id: string; name: string; kind: 'folder' | 'document' }[]>;
  /** Parsed JSON, the raw text if it is not valid JSON, or null if there is no manifest. */
  readManifest(rootFolderId: string): Promise<unknown | null>;
  writeManifest(rootFolderId: string, manifest: unknown): Promise<void>;
}
