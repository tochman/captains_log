/**
 * Cloud baseline for the on-device transcription spike (specs/006-whisper-spike). A MANUAL run, not
 * part of `npm test`: it sends fictional audio to the production transcriber adapter (billed API
 * calls) and writes one result file per recording in the same shape the tablet harness writes, so
 * transcribe-eval.ts can score both side by side.
 *
 *   OPENAI_API_KEY=… [TRANSCRIBE_MODEL=…] npx tsx test/eval/transcribe-cloud.ts \
 *     --audio <dir with <script id>.webm|.m4a and durations.json> --out <dir> [--ext webm] [--source tts]
 *
 * Only the fictional scripts in spike-scripts.json. Never point this at real recordings.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenAITranscriber, DEFAULT_TRANSCRIBE_MODEL } from '../../src/providers/openai/transcriber';
import type { Script } from './transcribe-eval';

const here = dirname(fileURLToPath(import.meta.url));

const MIME: Record<string, string> = { webm: 'audio/webm', m4a: 'audio/mp4', wav: 'audio/wav' };

async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string, fallback?: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  const dir = arg('--audio');
  const out = arg('--out');
  const ext = arg('--ext', 'webm')!;
  const source = arg('--source', 'tts')!;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!dir || !out || !apiKey) throw new Error('usage: OPENAI_API_KEY=… npx tsx test/eval/transcribe-cloud.ts --audio <dir> --out <dir> [--ext webm|m4a|wav] [--source tts|owner]');
  const model = process.env.TRANSCRIBE_MODEL ?? DEFAULT_TRANSCRIBE_MODEL;
  const scripts: Script[] = JSON.parse(readFileSync(join(here, 'spike-scripts.json'), 'utf8')).items;
  const durations: Record<string, number> = JSON.parse(readFileSync(join(dir, 'durations.json'), 'utf8'));
  const transcriber = createOpenAITranscriber({ apiKey, model });
  mkdirSync(out, { recursive: true });
  for (const s of scripts) {
    let audio: Buffer;
    try {
      audio = readFileSync(join(dir, `${s.id}.${ext}`));
    } catch {
      continue; // not every script has a recording
    }
    const started = Date.now();
    const { text } = await transcriber.transcribe({ operationId: `spike-${s.id}`, audio, mimeType: MIME[ext]!, languageHint: s.locale.startsWith('sv') ? 'sv' : 'en' });
    const result = { model: `cloud-${model}`, threads: 0, scriptId: s.id, locale: s.locale, source, audioSeconds: durations[s.id] ?? 0, transcribeMs: Date.now() - started, text };
    writeFileSync(join(out, `cloud-${model}_${s.id}_${source}_${ext}.json`), JSON.stringify(result));
    console.log(`${s.id}: ${result.transcribeMs} ms`);
  }
}
void main();
