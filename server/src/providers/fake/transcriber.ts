import type { Transcriber } from '../../processing/ports';
import { faultGate } from './faults';

/** Synthetic "speech": the audio bytes are the UTF-8 text that was "spoken". */
export function createFakeTranscriber(faults: string[] = []): Transcriber {
  const gate = faultGate(faults, 'stt');
  return {
    async transcribe({ audio }) {
      gate();
      return { text: new TextDecoder().decode(audio).trim() };
    },
  };
}
