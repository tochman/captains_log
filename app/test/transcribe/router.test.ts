import { describe, it, expect } from 'vitest';
import { routeBeforeListening, modelFor } from '../../src/transcribe/router';
import type { TranscriptionSettings } from '../../src/transcribe/types';
import { statusWith } from '../helpers/engine-status';

const on: TranscriptionSettings = { localTranscription: 'on', mobileData: false, betterSwedish: false };

describe('before listening: phone or cloud (spec 007 FR-L07, FR-L14; V1)', () => {
  it('listens with the detection model when everything is ready', () => {
    expect(routeBeforeListening({ settings: on, status: statusWith() })).toEqual({ route: 'listen', detect: 'detect-tiny' });
  });

  it('uses the cloud, without touching the models, when the owner chose cloud only', () => {
    expect(routeBeforeListening({ settings: { ...on, localTranscription: 'cloud-only' }, status: statusWith() })).toEqual({ route: 'cloud', reason: 'cloud-only' });
  });

  it('uses the cloud on a phone that cannot run the engine, whatever the reason', () => {
    for (const reason of ['abi', 'api', 'memory'] as const) {
      expect(routeBeforeListening({ settings: on, status: statusWith({}, { supported: false, reason }) })).toEqual({ route: 'cloud', reason: 'unsupported-device' });
    }
  });

  it('uses the cloud where there is no engine at all, as in a browser', () => {
    expect(routeBeforeListening({ settings: on, status: null })).toEqual({ route: 'cloud', reason: 'unsupported-device' });
  });

  it('uses the cloud while the detection model is missing, still downloading or damaged', () => {
    for (const s of [{ state: 'missing' }, { state: 'downloading', bytes: 1, total: 2 }, { state: 'paused', bytes: 1, total: 2 }, { state: 'verifying' }, { state: 'failed', reason: 'checksum' }] as const) {
      expect(routeBeforeListening({ settings: on, status: statusWith({ 'detect-tiny': s }) }), s.state).toEqual({ route: 'cloud', reason: 'no-model' });
    }
  });

  it('uses the cloud when neither the Swedish nor the English model is ready', () => {
    expect(routeBeforeListening({ settings: on, status: statusWith({ 'sv-kb-base': { state: 'missing' }, 'en-base': { state: 'missing' } }) })).toEqual({ route: 'cloud', reason: 'no-model' });
  });

  it('still listens with one of the two languages ready, because the owner may have downloaded only one', () => {
    expect(routeBeforeListening({ settings: on, status: statusWith({ 'en-base': { state: 'missing' } }) }).route).toBe('listen');
  });
});

describe('after listening: which model transcribes (FR-L12, FR-L09)', () => {
  it('uses the default Swedish model for Swedish', () => {
    expect(modelFor('sv', on, statusWith())).toBe('sv-kb-base');
  });
  it('uses the English model for English', () => {
    expect(modelFor('en', on, statusWith())).toBe('en-base');
  });
  it('uses KB-Whisper small for Swedish only when it is chosen and ready', () => {
    const ready = statusWith({ 'sv-kb-small': { state: 'ready' } });
    expect(modelFor('sv', { ...on, betterSwedish: true }, ready)).toBe('sv-kb-small');
    expect(modelFor('sv', on, ready)).toBe('sv-kb-base'); // downloaded but not chosen
    expect(modelFor('sv', { ...on, betterSwedish: true }, statusWith())).toBe('sv-kb-base'); // chosen but not downloaded
  });
  it('has no model for a language whose model is not ready', () => {
    expect(modelFor('en', on, statusWith({ 'en-base': { state: 'missing' } }))).toBeNull();
    expect(modelFor('sv', on, statusWith({ 'sv-kb-base': { state: 'failed', reason: 'network' } }))).toBeNull();
  });
});
