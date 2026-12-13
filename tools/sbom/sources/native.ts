import type { Item } from '../types';

const REPOSITORY = 'https://github.com/ggml-org/whisper.cpp';
const LLVM = 'Apache-2.0 WITH LLVM-exception';

/**
 * whisper.cpp and the ggml library inside it, both compiled into the app's native library (R3), and the two LLVM
 * runtimes the Android NDK adds to the package for it: the shared C++ runtime and the OpenMP runtime.
 */
export function nativeItems(i: { whisperVersion: string; whisperCommit: string | null; ggmlVersion: string; license: string; ndkVersion: string }): Item[] {
  // Without source history (an unpacked archive) the commit is not known; the version still identifies the engine.
  const commit = i.whisperCommit ?? undefined;
  const runtime = (name: string): Item => ({ group: 'android-ndk', name, version: i.ndkVersion, purl: `pkg:generic/android-ndk/${name}@${i.ndkVersion}`, licenses: [LLVM], source: ['native'] });
  return [
    { name: 'whisper.cpp', version: i.whisperVersion, purl: `pkg:generic/whisper.cpp@${i.whisperVersion}`, licenses: [i.license], source: ['native'], commit, repository: REPOSITORY },
    { name: 'ggml', version: i.ggmlVersion, purl: `pkg:generic/ggml@${i.ggmlVersion}`, licenses: [i.license], source: ['native'], commit, repository: REPOSITORY },
    runtime('libc++_shared'),
    runtime('libomp'),
  ];
}
