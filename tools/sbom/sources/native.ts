import type { Item } from '../types';

const REPOSITORY = 'https://github.com/ggml-org/whisper.cpp';

/** whisper.cpp and the ggml library inside it, both compiled into the app's native library (R3). */
export function nativeItems(i: { whisperVersion: string; whisperCommit: string | null; ggmlVersion: string; license: string }): Item[] {
  // Without source history (an unpacked archive) the commit is not known; the version still identifies the engine.
  const commit = i.whisperCommit ?? undefined;
  return [
    { name: 'whisper.cpp', version: i.whisperVersion, purl: `pkg:generic/whisper.cpp@${i.whisperVersion}`, licenses: [i.license], source: ['native'], commit, repository: REPOSITORY },
    { name: 'ggml', version: i.ggmlVersion, purl: `pkg:generic/ggml@${i.ggmlVersion}`, licenses: [i.license], source: ['native'], commit, repository: REPOSITORY },
  ];
}
