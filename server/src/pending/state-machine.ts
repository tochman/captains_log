import type { PendingStage } from '@captains-log/shared';

const END = ['DISCARDED', 'EXPIRED'] as const;

/** data-model.md § PendingItem state machine. */
const NEXT: Record<PendingStage, readonly PendingStage[]> = {
  AWAITING_TRANSCRIPTION: ['AWAITING_COMPOSITION', 'TRANSCRIPTION_NEEDS_ACTION', ...END],
  TRANSCRIPTION_NEEDS_ACTION: ['AWAITING_TRANSCRIPTION', ...END],
  AWAITING_COMPOSITION: ['READY_FOR_REVIEW', 'COMPOSITION_NEEDS_ACTION', ...END],
  COMPOSITION_NEEDS_ACTION: ['AWAITING_COMPOSITION', ...END],
  READY_FOR_REVIEW: ['AWAITING_SAVE', ...END],
  AWAITING_SAVE: ['SAVED', 'SAVE_NEEDS_ACTION', ...END],
  SAVE_NEEDS_ACTION: ['AWAITING_SAVE', ...END],
  SAVED: [],
  DISCARDED: [],
  EXPIRED: [],
};

export const canTransition = (from: PendingStage, to: PendingStage) => NEXT[from].includes(to);
export const isTerminal = (s: PendingStage) => NEXT[s].length === 0;

export function assertTransition(from: PendingStage, to: PendingStage) {
  if (!canTransition(from, to)) throw new Error(`illegal transition ${from} → ${to}`);
}
