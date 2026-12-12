import type { EngineStatus, ModelId, ModelState } from '../../src/transcribe/types';

const READY: ModelState = { state: 'ready' };
const MISSING: ModelState = { state: 'missing' };

/** An engine status for tests: every default model ready unless said otherwise. */
export function statusWith(over: Partial<Record<ModelId, ModelState>> = {}, extra: Partial<EngineStatus> = {}): EngineStatus {
  return {
    supported: true,
    freeBytes: 10_000_000_000,
    models: { 'detect-tiny': READY, 'sv-kb-base': READY, 'en-base': READY, 'sv-kb-small': MISSING, ...over },
    ...extra,
  };
}
