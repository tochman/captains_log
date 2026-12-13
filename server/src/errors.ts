import type { FailureKind } from '@captains-log/shared';

/** A failure from an external boundary, already classified. Never carries provider bodies. */
export class ProviderError extends Error {
  constructor(
    readonly kind: FailureKind,
    readonly retryAfterMs?: number,
  ) {
    super(kind);
    this.name = 'ProviderError';
  }
}

/**
 * Google accepted a write, but reading the document back did not show the entry where it belongs. Classified as
 * STRUCTURE_AMBIGUOUS ("the document needs a look", action REVIEW_DOCUMENT), so no new failure kind has to be added
 * to a database that already holds the old list; `reason` is a code, never any text, and is what the log gets.
 */
export class SaveNotConfirmed extends ProviderError {
  constructor(readonly reason: 'RANGE_MISSING' | 'TEXT_DIFFERS' | 'WRONG_DAY') {
    super('STRUCTURE_AMBIGUOUS');
    this.name = 'SaveNotConfirmed';
  }
}

/** The document changed since it was read (requiredRevisionId mismatch). */
export class RevisionConflict extends Error {
  constructor() {
    super('revision conflict');
    this.name = 'RevisionConflict';
  }
}

/** An HTTP-mappable error with a plain-language message (contracts/http-api.md § Error shape). */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly body: import('@captains-log/shared').ErrorBody,
  ) {
    super(body.error.code);
    this.name = 'HttpError';
  }
}
