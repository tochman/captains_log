import { describe, it, expect } from 'vitest';
import { createSettingsStore, DEFAULT_SETTINGS } from '../../src/transcribe/settings';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), raw: m };
};

describe('transcription settings (spec 007 FR-L14, FR-L04, FR-L12)', () => {
  it('starts on, Wi-Fi only, with the default Swedish model', () => {
    expect(createSettingsStore(memory()).get()).toEqual({ localTranscription: 'on', mobileData: false, betterSwedish: false });
    expect(DEFAULT_SETTINGS.localTranscription).toBe('on');
  });
  it('remembers a change, one setting at a time, and keeps the others', () => {
    const storage = memory();
    const a = createSettingsStore(storage);
    a.set({ localTranscription: 'cloud-only' });
    a.set({ betterSwedish: true });
    expect(createSettingsStore(storage).get()).toEqual({ localTranscription: 'cloud-only', mobileData: false, betterSwedish: true });
  });
  it('ignores damaged or unexpected stored values and falls back to the defaults for them', () => {
    const storage = memory();
    storage.setItem('cl-transcription-settings', 'not json');
    expect(createSettingsStore(storage).get()).toEqual(DEFAULT_SETTINGS);
    storage.setItem('cl-transcription-settings', JSON.stringify({ localTranscription: 'sometimes', mobileData: 'yes', betterSwedish: true, extra: 1 }));
    expect(createSettingsStore(storage).get()).toEqual({ ...DEFAULT_SETTINGS, betterSwedish: true });
  });
  it('tells listeners when a setting changes, and lets them stop listening', () => {
    const s = createSettingsStore(memory());
    const seen: string[] = [];
    const off = s.subscribe((v) => seen.push(v.localTranscription));
    s.set({ localTranscription: 'cloud-only' });
    off();
    s.set({ localTranscription: 'on' });
    expect(seen).toEqual(['cloud-only']);
  });
  it('still works when the storage refuses to write', () => {
    const s = createSettingsStore({ getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(() => s.set({ mobileData: true })).not.toThrow();
    expect(s.get().mobileData).toBe(true);
  });
});
