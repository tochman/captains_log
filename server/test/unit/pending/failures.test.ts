import { describe, it, expect } from 'vitest';
import { FAILURE_KINDS } from '@captains-log/shared';
import { classify, actionFor, FAILURE_MESSAGES, autoRetries } from '../../../src/pending/failures';
import { ProviderError, RevisionConflict } from '../../../src/errors';

describe('failure classification (data-model.md § Failure categories)', () => {
  it('maps provider and store errors to PendingItem.lastFailure', () => {
    for (const k of ['TRANSIENT', 'QUOTA_EXHAUSTED', 'AUTH_REVOKED', 'PERMISSION_DENIED', 'UNKNOWN'] as const) {
      expect(classify(new ProviderError(k))).toBe(k);
    }
    expect(classify(new RevisionConflict())).toBe('RETRIES_EXHAUSTED');
    expect(classify(new Error('SYNTHETIC body from provider'))).toBe('UNKNOWN');
    expect(classify('weird')).toBe('UNKNOWN');
  });

  it('only TRANSIENT retries automatically', () => {
    expect(FAILURE_KINDS.filter(autoRetries)).toEqual(['TRANSIENT']);
  });

  it.each([
    ['EMPTY_TRANSCRIPT', 'TRANSCRIPTION_NEEDS_ACTION', 'DISCARD'],
    ['AUTH_REVOKED', 'SAVE_NEEDS_ACTION', 'RECONNECT_GOOGLE'],
    ['PERMISSION_DENIED', 'SAVE_NEEDS_ACTION', 'RECONNECT_GOOGLE'],
    ['QUOTA_EXHAUSTED', 'COMPOSITION_NEEDS_ACTION', 'RETRY_LATER'],
    ['STRUCTURE_AMBIGUOUS', 'SAVE_NEEDS_ACTION', 'REVIEW_DOCUMENT'],
    ['DOCUMENT_FLAGGED', 'SAVE_NEEDS_ACTION', 'REVIEW_CHANGE'],
    ['RETRIES_EXHAUSTED', 'SAVE_NEEDS_ACTION', 'RETRY'],
    ['UNKNOWN', 'TRANSCRIPTION_NEEDS_ACTION', 'RETRY'],
    ['TRANSIENT', 'AWAITING_SAVE', 'RETRY'],
    [null, 'READY_FOR_REVIEW', 'NONE'],
    [null, 'AWAITING_COMPOSITION', 'NONE'],
  ] as const)('%s in %s → %s', (lastFailure, stage, action) => {
    expect(actionFor({ stage, lastFailure })).toBe(action);
  });

  it('has a plain, fixed message for every kind', () => {
    for (const k of FAILURE_KINDS) {
      expect(FAILURE_MESSAGES[k].length).toBeGreaterThan(10);
      expect(FAILURE_MESSAGES[k]).not.toMatch(/\{|http|error:/i);
    }
  });
});
