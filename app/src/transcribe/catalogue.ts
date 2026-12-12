import type { ModelId, ModelRole } from './types';

export interface CatalogueModel {
  id: ModelId;
  role: ModelRole;
  /** The owner-facing name. */
  name: string;
  /** Part of what the owner is offered by default; the rest are opt-in. */
  required: boolean;
  url: string;
  bytes: number;
  sha256: string;
  license: string;
}

const OPENAI = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';
const KB = (size: 'base' | 'small') => `https://huggingface.co/KBLab/kb-whisper-${size}/resolve/main/ggml-model-q5_0.bin`;

/**
 * The models the app may use, with the size and SHA-256 of each file (spec 007 FR-L03, contracts/plugin.md).
 * The native side holds the same list and checks it again, so a change here must be made there too.
 */
export const CATALOGUE: CatalogueModel[] = [
  {
    id: 'detect-tiny',
    role: 'detect',
    name: 'Language detection',
    required: true,
    url: `${OPENAI}/ggml-tiny-q5_1.bin`,
    bytes: 32_152_673,
    sha256: '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7',
    license: 'MIT',
  },
  {
    id: 'sv-kb-base',
    role: 'sv',
    name: 'Swedish',
    required: true,
    url: KB('base'),
    bytes: 55_295_450,
    sha256: 'aead29b356bca8840e72a8dc2286e2d69e6702639751a1e60cb3c8eacefec546',
    license: 'Apache-2.0',
  },
  {
    id: 'en-base',
    role: 'en',
    name: 'English',
    required: true,
    url: `${OPENAI}/ggml-base.en-q5_1.bin`,
    bytes: 59_721_011,
    sha256: '4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f',
    license: 'MIT',
  },
  {
    id: 'sv-kb-small',
    role: 'sv-better',
    name: 'Better Swedish',
    required: false,
    url: KB('small'),
    bytes: 175_209_680,
    sha256: '6768836a51abc902e420c613153e6d418c90ea2774e913274d02ab23170225b7',
    license: 'Apache-2.0',
  },
];

export const model = (id: ModelId): CatalogueModel => CATALOGUE.find((m) => m.id === id)!;
export const REQUIRED = CATALOGUE.filter((m) => m.required);
/** Bytes to download for the default models. */
export const REQUIRED_BYTES = REQUIRED.reduce((n, m) => n + m.bytes, 0);
