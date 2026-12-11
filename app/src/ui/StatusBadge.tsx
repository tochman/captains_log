export type StatusState = 'idle' | 'recording' | 'processing' | 'review' | 'saving' | 'saved' | 'attention' | 'error';

// Each state has its own glyph so state is never conveyed by colour alone (FR-046).
const GLYPH: Record<StatusState, string> = {
  idle: '○',
  recording: '●',
  processing: '◌',
  review: '✎',
  saving: '↻',
  saved: '✓',
  attention: '!',
  error: '✕',
};

export function StatusBadge({ state, label }: { state: StatusState; label: string }) {
  return (
    <span role="status" className="lcars-status" data-state={state}>
      <span aria-hidden="true">{GLYPH[state]}</span>
      {label}
    </span>
  );
}
