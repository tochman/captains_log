import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '../sbom');
const sources = (dir = SRC): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

describe('the generator can leak nothing it never reads (FR-S08; R8)', () => {
  it('does not read the environment, the signing properties, .env, the keystore or the server\'s data', () => {
    for (const file of sources()) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/process\.env/);
      expect(text, file).not.toMatch(/release-signing|\.env\b|\.jks|keystore|storePassword|keyPassword|OPENAI|GOOGLE_|SESSION_SECRET/i);
      expect(text, file).not.toMatch(/\bserver\/(data|src)|journal\.db|\.sqlite/);
    }
  });
});
