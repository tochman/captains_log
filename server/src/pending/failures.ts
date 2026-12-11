import type { Action, FailureKind, PendingStage } from '@captains-log/shared';
import { ProviderError, RevisionConflict } from '../errors';

/** data-model.md § Failure categories. Never inspects provider messages or bodies (FR-043). */
export function classify(err: unknown): FailureKind {
  if (err instanceof ProviderError) return err.kind;
  if (err instanceof RevisionConflict) return 'TRANSIENT'; // re-read and re-plan on the next attempt
  return 'UNKNOWN';
}

export const autoRetries = (kind: FailureKind) => kind === 'TRANSIENT';

const ACTIONS: Partial<Record<FailureKind, Action>> = {
  EMPTY_TRANSCRIPT: 'DISCARD',
  AUTH_REVOKED: 'RECONNECT_GOOGLE',
  PERMISSION_DENIED: 'RECONNECT_GOOGLE',
  QUOTA_EXHAUSTED: 'RETRY_LATER',
  STRUCTURE_AMBIGUOUS: 'REVIEW_DOCUMENT',
  DOCUMENT_FLAGGED: 'REVIEW_CHANGE',
};

export function actionFor(item: { stage: PendingStage; lastFailure: FailureKind | null }): Action {
  if (!item.lastFailure) return 'NONE';
  return ACTIONS[item.lastFailure] ?? 'RETRY';
}

export { FAILURE_MESSAGES } from '@captains-log/shared';
