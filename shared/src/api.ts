import { z } from 'zod';

// Enums mirror data-model.md (PendingItem.stage, PendingItem.lastFailure).
export const PENDING_STAGES = [
  'AWAITING_TRANSCRIPTION',
  'TRANSCRIPTION_NEEDS_ACTION',
  'AWAITING_COMPOSITION',
  'COMPOSITION_NEEDS_ACTION',
  'READY_FOR_REVIEW',
  'AWAITING_SAVE',
  'SAVE_NEEDS_ACTION',
  'SAVED',
  'DISCARDED',
  'EXPIRED',
] as const;
export type PendingStage = (typeof PENDING_STAGES)[number];

export const FAILURE_KINDS = [
  'TRANSIENT',
  'QUOTA_EXHAUSTED',
  'AUTH_REVOKED',
  'PERMISSION_DENIED',
  'STRUCTURE_AMBIGUOUS',
  'DOCUMENT_FLAGGED',
  'EMPTY_TRANSCRIPT',
  'RETRIES_EXHAUSTED',
  'UNKNOWN',
] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];

export const ERROR_CODES = [
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'VALIDATION',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL',
  ...FAILURE_KINDS,
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ACTIONS = [
  'NONE',
  'SIGN_IN',
  'RECONNECT_GOOGLE',
  'RETRY',
  'RETRY_LATER',
  'DISCARD',
  'REVIEW_DOCUMENT',
  'REVIEW_CHANGE',
] as const;
export type Action = (typeof ACTIONS)[number];

export const ErrorBody = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string(), action: z.enum(ACTIONS) }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** data-model.md § Text validation */
export const APPROVED_TEXT_MAX = 20_000;
/** A calendar date as the journal keeps it, YYYY-MM-DD. Whether it is a real date is the server's to judge, with a plain message. */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * `journalDate` is the date the entry belongs to (spec 009). Left out, it is the date heard in the recording, else today's.
 * Kept loose here so the server can answer a bad one with its own plain message.
 */
export const ApproveRequest = z.object({ text: z.string().trim().min(1).max(APPROVED_TEXT_MAX), journalDate: z.string().max(12).optional() });

/** Which date a review is about to save under, and why (spec 009, contracts/http-api.md). */
export const JOURNAL_DATE_SOURCES = ['TODAY', 'HEARD', 'QUESTION'] as const;
export const JournalDateState = z.object({
  today: IsoDate,
  /** The date selected now; null while a question about the date is open. */
  date: IsoDate.nullable(),
  source: z.enum(JOURNAL_DATE_SOURCES),
  question: z.string().optional(),
  candidates: z.array(IsoDate).optional(),
});
export type JournalDateState = z.infer<typeof JournalDateState>;

/** Who turned the recording into text: the phone itself or the transcription provider (spec 007, FR-L08). */
export const TRANSCRIBED_BY = ['PHONE', 'CLOUD'] as const;
export const TranscribedBy = z.enum(TRANSCRIBED_BY);
export type TranscribedBy = z.infer<typeof TranscribedBy>;

export const ItemStatus = z.object({
  id: z.uuid(),
  stage: z.enum(PENDING_STAGES),
  lastFailure: z.enum(FAILURE_KINDS).nullable(),
  action: z.enum(ACTIONS),
  /** A server that does not say is an older one: its transcription was the cloud's. */
  transcribedBy: TranscribedBy.default('CLOUD'),
  /** Once saved: the day it is under and the month's document, so the owner can see where it went. A server that does not say is an older one. */
  savedUnder: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), documentUrl: z.url() }).optional(),
});
export type ItemStatus = z.infer<typeof ItemStatus>;

export const ReviewPayload = z.object({
  id: z.uuid(),
  transcript: z.string(),
  composed: z.string(),
  uncertainSpans: z.array(z.object({ start: z.number().int(), end: z.number().int() })),
  transcribedBy: TranscribedBy.default('CLOUD'),
  /** Absent from a server that does not know about dated entries: the entry is for today. */
  journalDate: JournalDateState.optional(),
});
export type ReviewPayload = z.infer<typeof ReviewPayload>;

/** PUT /api/items/{id}/transcript: the text the phone made itself (spec 007, FR-L10). Never logged. */
export const TRANSCRIPT_MAX = 20_000;
export const TranscriptRequest = z.strictObject({
  text: z.string().trim().min(1).max(TRANSCRIPT_MAX),
  language: z.enum(['sv', 'en']),
});
export type TranscriptRequest = z.infer<typeof TranscriptRequest>;

export const GOOGLE_STATUSES = ['NOT_CONNECTED', 'CONNECTED', 'EXPIRED', 'REVOKED'] as const;
export type GoogleStatus = (typeof GOOGLE_STATUSES)[number];

/** GET /api/me — no token or credential ever appears here (FR-006). */
export const Me = z.object({
  owner: z.literal(true),
  /** The owner's Google display name for the header; null when Google sent none. */
  name: z.string().max(100).nullable(),
  google: z.object({ status: z.enum(GOOGLE_STATUSES) }),
  attentionCount: z.number().int().min(0),
});
export type Me = z.infer<typeof Me>;

/** GET /api/items entry: stage and timing only, never content (FR-039). */
export const PendingListItem = z.object({
  id: z.uuid(),
  stage: z.enum(PENDING_STAGES),
  createdAt: z.iso.datetime(),
  lastFailure: z.enum(FAILURE_KINDS).nullable(),
  action: z.enum(ACTIONS),
  remindDue: z.enum(['REMINDER', 'DELETE_NOTICE']).nullable(),
  remindAt: z.iso.datetime(),
  noticeAt: z.iso.datetime(),
  deleteAt: z.iso.datetime(),
});
export type PendingListItem = z.infer<typeof PendingListItem>;

export const BLOB_KINDS = ['AUDIO', 'TRANSCRIPT', 'COMPOSED', 'APPROVED'] as const;
/** GET /privacy (FR-045). */
export const PrivacyInfo = z.object({
  providers: z.array(z.object({ role: z.string(), provider: z.string(), receives: z.string(), purpose: z.string(), retention: z.string() })),
});
export type PrivacyInfo = z.infer<typeof PrivacyInfo>;

/** GET /flags (contracts/http-api.md § Flags & info). Metadata only. */
export const Flag = z.object({
  documentId: z.string(),
  flaggedAt: z.string(),
  modifiedTime: z.string().nullable(),
  modifiedByOwner: z.boolean().nullable(),
  historyMayBeIncomplete: z.literal(true),
});
export type Flag = z.infer<typeof Flag>;

export const DiscardPreview = z.object({ deletes: z.array(z.enum(BLOB_KINDS)) });

/** Plain, fixed, content-free text for each failure, shared by server and app (FR-043). */
export const FAILURE_MESSAGES: Record<FailureKind, string> = {
  TRANSIENT: 'A temporary problem. Retrying automatically.',
  QUOTA_EXHAUSTED: 'The service limit was reached. Try again later.',
  AUTH_REVOKED: 'Google access has ended. Reconnect Google to continue.',
  PERMISSION_DENIED: 'Access to the journal document was lost. Reconnect Google to continue.',
  STRUCTURE_AMBIGUOUS: 'Captain’s Log could not confirm that the entry is in the right place in the journal document. Check the document before you retry or discard; the entry is kept here until you do.',
  DOCUMENT_FLAGGED: 'The journal document changed unexpectedly. Review the change to continue.',
  EMPTY_TRANSCRIPT: 'Nothing was heard in this recording. You can discard it.',
  RETRIES_EXHAUSTED: 'Automatic retries did not succeed. Retry now or discard.',
  UNKNOWN: 'Something went wrong. Retry now or discard.',
};

/**
 * GET /api/journal/index (specs/005-journal-index): the journal by year and month. Metadata only,
 * never entry text; `url` is there exactly when the monthly document is still available (FR-J06).
 */
export const IndexMonth = z.strictObject({
  month: z.number().int().min(1).max(12),
  available: z.boolean(),
  current: z.boolean(),
  url: z.url().optional(),
}).refine((m) => m.available === (m.url !== undefined), { message: 'a link is present exactly when the document is available' });
export type IndexMonth = z.infer<typeof IndexMonth>;

export const JournalIndex = z.strictObject({
  years: z.array(z.strictObject({ year: z.number().int(), months: z.array(IndexMonth) })),
});
export type JournalIndex = z.infer<typeof JournalIndex>;
