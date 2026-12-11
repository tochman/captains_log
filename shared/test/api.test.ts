import { describe, it, expect } from 'vitest';
import { ApproveRequest, ErrorBody, PENDING_STAGES, FAILURE_KINDS, APPROVED_TEXT_MAX } from '../src/api';

describe('shared API schemas', () => {
  it('validates the error shape', () => {
    expect(ErrorBody.safeParse({ error: { code: 'AUTH_REVOKED', message: 'Google access was revoked.', action: 'RECONNECT_GOOGLE' } }).success).toBe(true);
    expect(ErrorBody.safeParse({ error: { code: 'NOPE', message: 'x', action: 'NONE' } }).success).toBe(false);
  });

  it('approved text is trimmed, non-empty and capped (data-model.md § Text validation)', () => {
    expect(ApproveRequest.parse({ text: '  hello  ' }).text).toBe('hello');
    expect(ApproveRequest.safeParse({ text: '   ' }).success).toBe(false);
    expect(ApproveRequest.safeParse({ text: 'a'.repeat(APPROVED_TEXT_MAX) }).success).toBe(true);
    expect(ApproveRequest.safeParse({ text: 'a'.repeat(APPROVED_TEXT_MAX + 1) }).success).toBe(false);
  });

  it('exposes the stage and failure enums from data-model.md', () => {
    expect(PENDING_STAGES).toContain('READY_FOR_REVIEW');
    expect(FAILURE_KINDS).toContain('EMPTY_TRANSCRIPT');
  });
});
