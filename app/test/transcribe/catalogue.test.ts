import { describe, it, expect } from 'vitest';
import { CATALOGUE, REQUIRED, REQUIRED_BYTES, model } from '../../src/transcribe/catalogue';

describe('the model catalogue (spec 007 FR-L02, FR-L03; V9)', () => {
  it('has a size and a 64-character SHA-256 for every model, so a file can always be checked', () => {
    for (const m of CATALOGUE) {
      expect(m.sha256, m.id).toMatch(/^[0-9a-f]{64}$/);
      expect(m.bytes, m.id).toBeGreaterThan(1_000_000);
      expect(m.license, m.id).not.toBe('');
    }
  });

  it('fetches only from HTTPS on Hugging Face, from the two repositories the models come from', () => {
    for (const m of CATALOGUE) {
      expect(m.url, m.id).toMatch(/^https:\/\/huggingface\.co\/(ggerganov\/whisper\.cpp|KBLab\/kb-whisper-(base|small))\/resolve\/main\/[\w.-]+\.bin$/);
    }
  });

  it('is exactly the models in contracts/plugin.md, with their sizes and checksums', () => {
    expect(CATALOGUE.map((m) => [m.id, m.role, m.bytes, m.sha256.slice(0, 8)])).toEqual([
      ['detect-tiny', 'detect', 32_152_673, '81871056'],
      ['sv-kb-base', 'sv', 55_295_450, 'aead29b3'],
      ['en-base', 'en', 59_721_011, '4baf70dd'],
      ['sv-kb-small', 'sv-better', 175_209_680, '6768836a'],
    ]);
  });

  it('asks for detection, Swedish and English by default, and the better Swedish only on request', () => {
    expect(REQUIRED.map((m) => m.id)).toEqual(['detect-tiny', 'sv-kb-base', 'en-base']);
    expect(model('sv-kb-small').required).toBe(false);
    expect(REQUIRED_BYTES).toBe(32_152_673 + 55_295_450 + 59_721_011);
  });

  it('has one model for each role, and no model id twice', () => {
    expect(new Set(CATALOGUE.map((m) => m.id)).size).toBe(CATALOGUE.length);
    expect(new Set(CATALOGUE.map((m) => m.role)).size).toBe(CATALOGUE.length);
  });
});
