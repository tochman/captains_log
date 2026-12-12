import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bodyFromBlocks, type Block, type DocsBody } from '../../src/journal/docs-model';

export const loadFixture = (name: string): DocsBody =>
  JSON.parse(readFileSync(join(__dirname, '../fixtures/docs', `${name}.json`), 'utf8'));

/** A body whose final paragraph has text: Docs always ends in a paragraph, and here it is the last one typed. */
export function bodyEndingInText(blocks: Block[]): DocsBody {
  const body = bodyFromBlocks(blocks);
  body.content.pop(); // the blank terminator bodyFromBlocks adds
  return body;
}
