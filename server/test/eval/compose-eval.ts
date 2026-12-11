/**
 * Manual SC-007 review aid (T103). NOT part of `npm test`: run it by hand against a composer and
 * read the report. Automated checks are only a first filter; a person still judges every output
 * for invented events, opinions, emotions or facts, and for first person.
 *
 *   npx tsx test/eval/compose-eval.ts            # fake composer (smoke run)
 *   ANTHROPIC_API_KEY=… [COMPOSE_MODEL=…] npx tsx test/eval/compose-eval.ts --real
 *                                                # the Claude adapter (billed API calls)
 *
 * Uses only the synthetic dictations in dictations.json; never point this at real journal text.
 */
import { readFileSync } from 'node:fs';

import { createFakeComposer } from '../../src/providers/fake/composer';
import { createAnthropicComposer } from '../../src/providers/anthropic/composer';
import type { Composer } from '../../src/processing/ports';

interface Item {
  id: string;
  locale: string;
  transcript: string;
  mustKeep: string[];
  mustNotAdd: string[];
}

const FIRST_PERSON = /\b(jag|mig|min|mitt|mina|vi|oss|i|i'm|i'll|me|my|we|us|our)\b/i;

export async function evaluate(composer: Composer, items: Item[]) {
  const rows = [];
  for (const it of items) {
    const { text } = await composer.compose({
      operationId: `eval-${it.id}`,
      transcript: it.transcript,
      locale: it.locale,
    });
    const lower = text.toLowerCase();
    const lost = it.mustKeep.filter((k) => !lower.includes(k.toLowerCase()));
    const added = it.mustNotAdd.filter(
      (w) =>
        lower.includes(w.toLowerCase()) && !it.transcript.toLowerCase().includes(w.toLowerCase()),
    );
    const firstPerson = !FIRST_PERSON.test(it.transcript) || FIRST_PERSON.test(text);
    rows.push({
      id: it.id,
      ok: !lost.length && !added.length && firstPerson,
      lost,
      added,
      firstPerson,
      text,
    });
  }
  return rows;
}

if (process.argv[1]?.endsWith('compose-eval.ts')) {
  const { items } = JSON.parse(
    readFileSync(new URL('./dictations.json', import.meta.url), 'utf8'),
  ) as { items: Item[] };
  const real = process.argv.includes('--real');
  if (real && !process.env.ANTHROPIC_API_KEY) throw new Error('--real needs ANTHROPIC_API_KEY');
  const composer = real
    ? createAnthropicComposer({ apiKey: process.env.ANTHROPIC_API_KEY!, model: process.env.COMPOSE_MODEL })
    : createFakeComposer([]);
  const rows = await evaluate(composer, items);
  for (const r of rows) {
    console.log(
      `${r.ok ? 'PASS' : 'CHECK'} ${r.id}${r.lost.length ? ` lost=${r.lost.join('|')}` : ''}${r.added.length ? ` added=${r.added.join('|')}` : ''}${r.firstPerson ? '' : ' first-person-lost'}`,
    );
    console.log(`     ${r.text}`);
  }
  console.log(
    `\n${rows.filter((r) => r.ok).length}/${rows.length} pass the automatic filter. Now read every output for invented content (SC-007).`,
  );
}
