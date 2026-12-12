import { describe, it, expect } from 'vitest';
import { ApproveRequest, ErrorBody, JournalIndex, PENDING_STAGES, FAILURE_KINDS, APPROVED_TEXT_MAX } from '../src/api';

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

describe('JournalIndex (GET /api/journal/index, spec 005)', () => {
  const example = {
    years: [
      {
        year: 2026,
        months: [
          { month: 12, available: true, current: true, url: 'https://docs.google.com/document/d/doc-12/edit' },
          { month: 9, available: false, current: false },
        ],
      },
    ],
  };
  it('accepts the contract example and an empty journal', () => {
    expect(JournalIndex.safeParse(example).success).toBe(true);
    expect(JournalIndex.safeParse({ years: [] }).success).toBe(true);
  });
  it('requires a link exactly when the document is available', () => {
    const bad = (m: object) => JournalIndex.safeParse({ years: [{ year: 2026, months: [m] }] }).success;
    expect(bad({ month: 9, available: false, current: false, url: 'https://docs.google.com/document/d/x/edit' })).toBe(false);
    expect(bad({ month: 9, available: true, current: false })).toBe(false);
  });
  it('refuses anything beyond the contract, so no content can ride along', () => {
    expect(JournalIndex.safeParse({ years: [{ year: 2026, months: [{ month: 1, available: false, current: false, text: 'Fictional' }] }] }).success).toBe(false);
    expect(JournalIndex.safeParse({ years: [], extra: 1 }).success).toBe(false);
    expect(JournalIndex.safeParse({ years: [{ year: 2026, months: [{ month: 13, available: false, current: false }] }] }).success).toBe(false);
  });
});
