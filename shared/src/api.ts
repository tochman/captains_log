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
export const ApproveRequest = z.object({ text: z.string().trim().min(1).max(APPROVED_TEXT_MAX) });

export const ItemStatus = z.object({
  id: z.uuid(),
  stage: z.enum(PENDING_STAGES),
  lastFailure: z.enum(FAILURE_KINDS).nullable(),
  action: z.enum(ACTIONS),
});
export type ItemStatus = z.infer<typeof ItemStatus>;

export const ReviewPayload = z.object({
  id: z.uuid(),
  transcript: z.string(),
  composed: z.string(),
  uncertainSpans: z.array(z.object({ start: z.number().int(), end: z.number().int() })),
});
export type ReviewPayload = z.infer<typeof ReviewPayload>;

export const GOOGLE_STATUSES = ['NOT_CONNECTED', 'CONNECTED', 'EXPIRED', 'REVOKED'] as const;
export type GoogleStatus = (typeof GOOGLE_STATUSES)[number];

/** GET /api/me — no token or credential ever appears here (FR-006). */
export const Me = z.object({
  owner: z.literal(true),
  google: z.object({ status: z.enum(GOOGLE_STATUSES) }),
  attentionCount: z.number().int().min(0),
});
export type Me = z.infer<typeof Me>;
