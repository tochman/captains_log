import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DocsBody } from '../../src/journal/docs-model';

export const loadFixture = (name: string): DocsBody =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/docs', `${name}.json`), 'utf8'));
