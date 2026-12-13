# Contract: the on-device transcription plugin (Capacitor, Android)

A local plugin `Transcribe` (Kotlin), like the existing `AppSettings` plugin. The engine runs in a bound service in the `:whisper` process.

## Methods

| Method | Input | Result |
|---|---|---|
| `status()` | – | `{ supported: boolean, reason?: 'abi' \| 'api' \| 'memory' (total RAM under 2.5 GB, `TranscribePlugin.MIN_MEMORY_BYTES`), models: [{ id, state, bytes?, total? }], freeBytes }` |
| `download({ id, mobileData })` | model id | resolves when verified (`ready`) or rejects with `{ reason: 'space' \| 'network' \| 'checksum' \| 'cancelled' \| 'unknown' }`; emits `progress` events |
| `cancel({ id })` | model id | stops and keeps the `.part` file for resume |
| `remove({ id })` | model id | deletes the file |
| `detectLanguage({ path, model })` | recording path, detection model id | `{ sv, en }`: the probabilities of Swedish and English in the first 30 seconds; the app's rule (`app/src/transcribe/language.ts`) decides the language |
| `transcribe({ path, model, language })` | recording path, model id | `{ text, seconds, model }`, or rejects with `{ reason: 'engine' \| 'memory' \| 'model' }` |
| ~~`cancelTranscription()`~~ | – | **not built** (convergence 2026-12-13): a transcription runs to its end or is ended by the stall watchdog (no progress for 180 s), and slowness alone never hands a recording to the cloud |

## Events

`progress { id, bytes, total }` while downloading (a model's state is also `verifying` while its checksum is computed; the native side never reports `failed`, a failed download is the rejection of `download`); `transcribing { fraction }` while transcribing (windows done over windows total).

## Rules

- Paths are inside the app's private directory; the plugin refuses any other path.
- A file that is not verified is never loaded; a verified file is re-checked by size on load.
- A crash or kill of the `:whisper` process rejects the running call with `engine` and is not fatal to the app; the service is restarted on the next call.
- No call logs text, paths or audio. Errors carry a reason code only.

## Model catalogue

Defined in the app (`app/src/transcribe/catalogue.ts`), mirrored in the plugin so it can verify without trusting JavaScript:

| id | role | file | bytes | SHA-256 |
|---|---|---|---|---|
| `detect-tiny` | language detection | `ggml-tiny-q5_1.bin` | 32,152,673 | `818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7` |
| `sv-kb-base` | Swedish (default) | KB-Whisper base `ggml-model-q5_0.bin` | 55,295,450 | `aead29b356bca8840e72a8dc2286e2d69e6702639751a1e60cb3c8eacefec546` |
| `en-base` | English | `ggml-base.en-q5_1.bin` | 59,721,011 | `4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f` |
| `sv-kb-small` | Swedish (opt-in) | KB-Whisper small `ggml-model-q5_0.bin` | 175,209,680 | `6768836a51abc902e420c613153e6d418c90ea2774e913274d02ab23170225b7` |

URLs: `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/` for the OpenAI files and `https://huggingface.co/KBLab/kb-whisper-{base,small}/resolve/main/ggml-model-q5_0.bin` for the Swedish ones.
