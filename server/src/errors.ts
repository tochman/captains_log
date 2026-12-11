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
