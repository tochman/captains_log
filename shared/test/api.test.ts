import { describe, it, expect } from 'vitest';
import { ApproveRequest, JournalDateState, ErrorBody, ItemStatus, JournalIndex, ReviewPayload, TranscribedBy, TranscriptRequest, PENDING_STAGES, FAILURE_KINDS, APPROVED_TEXT_MAX } from '../src/api';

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

describe('transcript from the phone (spec 007, FR-L10)', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  it('knows who transcribed: the phone or the cloud', () => {
    expect(TranscribedBy.options).toEqual(['PHONE', 'CLOUD']);
  });
  it('labels an item status and a review as cloud-transcribed when an older server says nothing', () => {
    expect(ItemStatus.parse({ id, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE' }).transcribedBy).toBe('CLOUD');
    expect(ItemStatus.parse({ id, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE', transcribedBy: 'PHONE' }).transcribedBy).toBe('PHONE');
    expect(ReviewPayload.parse({ id, transcript: 't', composed: 'c', uncertainSpans: [] }).transcribedBy).toBe('CLOUD');
    expect(ItemStatus.safeParse({ id, stage: 'AWAITING_COMPOSITION', lastFailure: null, action: 'NONE', transcribedBy: 'ROBOT' }).success).toBe(false);
  });
  it('takes a trimmed, non-empty, capped transcript in Swedish or English only', () => {
    expect(TranscriptRequest.parse({ text: '  hej  ', language: 'sv' })).toEqual({ text: 'hej', language: 'sv' });
    expect(TranscriptRequest.safeParse({ text: '   ', language: 'sv' }).success).toBe(false);
    expect(TranscriptRequest.safeParse({ text: 'x'.repeat(20_001), language: 'en' }).success).toBe(false);
    expect(TranscriptRequest.safeParse({ text: 'x'.repeat(20_000), language: 'en' }).success).toBe(true);
    expect(TranscriptRequest.safeParse({ text: 'hola', language: 'es' }).success).toBe(false);
    expect(TranscriptRequest.safeParse({ text: 'hola', language: 'sv', extra: 1 }).success).toBe(false);
  });
});

describe('the journal date on review and approval (spec 009)', () => {
  it('approval may carry a journal date, and may not', () => {
    expect(ApproveRequest.parse({ text: 'x', journalDate: '2024-10-14' }).journalDate).toBe('2024-10-14');
    expect(ApproveRequest.parse({ text: 'x' }).journalDate).toBeUndefined();
    expect(ApproveRequest.safeParse({ text: 'x', journalDate: 'a'.repeat(50) }).success).toBe(false);
    expect(ApproveRequest.safeParse({ text: 'x', journalDate: 20241014 }).success).toBe(false);
  });
  it('the review says what the date is and where it came from', () => {
    const base = { id: '11111111-1111-4111-8111-111111111111', transcript: 't', composed: 'c', uncertainSpans: [] };
    expect(ReviewPayload.parse(base).journalDate).toBeUndefined(); // an older server
    expect(ReviewPayload.parse({ ...base, journalDate: { today: '2026-12-12', date: '2026-12-12', source: 'TODAY' } }).journalDate).toMatchObject({ source: 'TODAY' });
    const q = { today: '2026-12-12', date: null, source: 'QUESTION', question: 'Which year was that?', candidates: ['2026-10-14', '2025-10-14'] };
    expect(JournalDateState.parse(q)).toEqual(q);
  });
  it('refuses a source it does not know, and a date that is not a date string', () => {
    expect(JournalDateState.safeParse({ today: '2026-12-12', date: null, source: 'GUESSED' }).success).toBe(false);
    expect(JournalDateState.safeParse({ today: 'today', date: null, source: 'TODAY' }).success).toBe(false);
    expect(JournalDateState.safeParse({ today: '2026-12-12', date: null, source: 'QUESTION', candidates: ['tomorrow'] }).success).toBe(false);
  });
});
