import { describe, it, expect } from 'vitest';
import { createCloudReasons } from '../../src/transcribe/cloud-reason';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), raw: m };
};

describe('remembering why the cloud was used (spec 007 FR-L08)', () => {
  it('keeps a reason per entry, across a restart, and forgets one on request', () => {
    const storage = mem();
    const a = createCloudReasons(storage);
    a.set('x', 'low-memory');
    a.set('y', 'engine-failed');
    expect(createCloudReasons(storage).get('x')).toBe('low-memory');
    a.clear('x');
    expect(createCloudReasons(storage).get('x')).toBeUndefined();
    expect(createCloudReasons(storage).get('y')).toBe('engine-failed');
  });
  it('keeps nothing but ids and reason words', () => {
    const storage = mem();
    createCloudReasons(storage).set('x', 'language');
    expect(storage.raw.get('cl-cloud-reasons')).toBe('{"x":"language"}');
  });
  it('shrugs off damaged or unexpected stored values and a storage that refuses to write', () => {
    const storage = mem();
    storage.setItem('cl-cloud-reasons', 'not json');
    expect(createCloudReasons(storage).get('x')).toBeUndefined();
    storage.setItem('cl-cloud-reasons', '[1,2]');
    expect(createCloudReasons(storage).get('x')).toBeUndefined();
    expect(() => createCloudReasons({ getItem: () => null, setItem: () => { throw new Error('full'); } }).set('x', 'language')).not.toThrow();
  });
});
