/**
 * Scoring for the on-device transcription spike (specs/006-whisper-spike, US-0205). NOT part of
 * `npm test` as a run; the word-error-rate functions are unit-tested in transcribe-eval.test.ts.
 *
 *   npx tsx test/eval/transcribe-eval.ts --results <dir of result .json files>
 *
 * Each result file is what the spike harness writes on the device (or the cloud run writes for the
 * baseline): { model, threads, scriptId, source, audioSeconds, loadMs, decodeMs, transcribeMs, text }.
 * Scripts and their ground-truth text are in spike-scripts.json. Fictional text only; never point
 * this at real journal audio or text.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Case folded, punctuation gone, Swedish letters kept, hyphens and dashes as word breaks. */
export function normalise(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’‘"“”„]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const words = (t: string) => (normalise(t) === '' ? [] : normalise(t).split(' '));

/** Word-level edit distance (substitutions, insertions and deletions) against the reference. */
export function wordErrors(reference: string, hypothesis: string): { errors: number; refWords: number } {
  const r = words(reference);
  const h = words(hypothesis);
  let prev = Array.from({ length: h.length + 1 }, (_, j) => j);
  for (let i = 1; i <= r.length; i++) {
    const row = [i];
    for (let j = 1; j <= h.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (r[i - 1] === h[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return { errors: prev[h.length]!, refWords: r.length };
}

/** Errors over all reference words, so a long clip counts for more than a short one. */
export function corpusWer(pairs: { reference: string; hypothesis: string }[]): number {
  let errors = 0;
  let refWords = 0;
  for (const p of pairs) {
    const w = wordErrors(p.reference, p.hypothesis);
    errors += w.errors;
    refWords += w.refWords;
  }
  return refWords === 0 ? 0 : errors / refWords;
}

export interface Script {
  id: string;
  locale: string;
  text: string;
}
export interface SpikeResult {
  model: string;
  threads: number;
  scriptId: string;
  locale: string;
  source: string;
  audioSeconds: number;
  transcribeMs: number;
  text: string;
}

/** One row per model, thread count, language and audio source: WER and real-time factor. */
export function summarise(scripts: Script[], results: SpikeResult[]) {
  const byId = new Map(scripts.map((s) => [s.id, s]));
  const groups = new Map<string, { head: SpikeResult; pairs: { reference: string; hypothesis: string }[]; audio: number; ms: number }>();
  for (const r of results) {
    const script = byId.get(r.scriptId);
    if (!script || typeof r.text !== 'string') continue;
    const key = [r.model, r.threads, r.locale, r.source].join('|');
    const g = groups.get(key) ?? { head: r, pairs: [], audio: 0, ms: 0 };
    g.pairs.push({ reference: script.text, hypothesis: r.text });
    g.audio += r.audioSeconds;
    g.ms += r.transcribeMs;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ model: g.head.model, threads: g.head.threads, locale: g.head.locale, source: g.head.source, clips: g.pairs.length, wer: corpusWer(g.pairs), rtf: g.ms / 1000 / g.audio }))
    .sort((a, b) => a.model.localeCompare(b.model) || a.threads - b.threads || a.locale.localeCompare(b.locale) || a.source.localeCompare(b.source));
}

function main() {
  const args = process.argv.slice(2);
  const dir = args[args.indexOf('--results') + 1];
  if (!dir) throw new Error('usage: npx tsx test/eval/transcribe-eval.ts --results <dir>');
  const scripts: Script[] = JSON.parse(readFileSync(join(here, 'spike-scripts.json'), 'utf8')).items;
  const results = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as SpikeResult);
  console.table(summarise(scripts, results).map((r) => ({ ...r, wer: `${(r.wer * 100).toFixed(1)}%`, rtf: r.rtf.toFixed(2) })));
}
if (process.argv[1] && process.argv[1].endsWith('transcribe-eval.ts')) main();
