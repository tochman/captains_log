import { ProviderError } from '../../errors';

/**
 * Fault injection for fakes, from FAKE_FAIL entries like `stt:transient:2` or `llm:quota`.
 * `transient:N` fails the first N calls; `quota` always fails.
 */
export function faultGate(faults: string[], prefix: 'stt' | 'llm') {
  let transientLeft = 0;
  let quota = false;
  for (const f of faults) {
    const [p, kind, n] = f.split(':');
    if (p !== prefix) continue;
    if (kind === 'transient') transientLeft += Number(n ?? 1);
    if (kind === 'quota') quota = true;
  }
  return () => {
    if (quota) throw new ProviderError('QUOTA_EXHAUSTED');
    if (transientLeft > 0) {
      transientLeft--;
      throw new ProviderError('TRANSIENT', 1_000);
    }
  };
}
