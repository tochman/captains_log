import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { App } from '../../src/App';
import { JournalFlow } from '../../src/screens/JournalFlow';
import { ApiError } from '../../src/api/client';

// Every state of the record → review → save flow inside the app shell (SC-008, FR-048). The idle
// screen is covered in screens-a11y.test.tsx; these are the states a person actually passes through.
const ID = '11111111-1111-4111-8111-111111111111';
const status = (stage: string, lastFailure: string | null = null, action = 'NONE') => ({ id: ID, stage, lastFailure, action });

function setup(getItem: () => Promise<unknown>) {
  const api = {
    uploadAudio: vi.fn(async () => status('AWAITING_TRANSCRIPTION')),
    getItem: vi.fn(getItem),
    getReview: vi.fn(async () => ({ id: ID, transcript: 'i walked to the ??bridge??', composed: 'I walked to the bridge', uncertainSpans: [{ start: 17, end: 25 }] })),
    approve: vi.fn(async () => status('AWAITING_SAVE')),
    discard: vi.fn(async () => {}),
  };
  const recorder = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => ({ id: ID, audio: new Blob(['a'], { type: 'audio/webm' }), seconds: 12 })),
    state: () => 'idle' as const,
    level: () => 0.3,
    on: () => {},
  };
  const local = { saveLocal: vi.fn(async () => {}), markReceived: vi.fn(async () => {}), loadLocal: vi.fn(async () => null), deleteLocal: vi.fn(async () => {}) };
  const Record = () => <JournalFlow api={api as never} recorder={recorder as never} local={local as never} pollMs={0} />;
  const view = render(<App screens={{ record: Record, journal: Record, settings: Record }} attention={1} />);
  return { ...view, api };
}
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const record = async () => {
  await click('Tap to record');
  await click('Tap to stop');
};
// jsdom has no layout, so axe cannot compute colour contrast; that is checked from the tokens.
const violations = async (container: HTMLElement) =>
  (await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`);

describe('flow states have no accessibility violations (SC-008)', () => {
  it('recording', async () => {
    const { container } = setup(async () => status('READY_FOR_REVIEW'));
    await click('Tap to record');
    expect(await screen.findByRole('timer')).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it('recording stopped, with playback', async () => {
    const { container } = setup(async () => status('READY_FOR_REVIEW'));
    await record();
    expect(await screen.findByRole('button', { name: 'Submit for transcription' })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it('transcribing and composing', async () => {
    const { container } = setup(async () => status('AWAITING_TRANSCRIPTION')); // never finishes
    await record();
    await click('Submit for transcription');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Transcribing and composing'));
    expect(await violations(container)).toEqual([]);
  });

  it('review, with the original transcription folded away and the uncertain passages marked', async () => {
    const { container } = setup(async () => status('READY_FOR_REVIEW'));
    await record();
    await click('Submit for transcription');
    expect(await screen.findByRole('textbox', { name: 'Journal draft (editable)' })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
    await userEvent.click(screen.getByText('Original transcription')); // opened
    expect(await violations(container)).toEqual([]);
  });

  it('confirming a discard', async () => {
    const { container } = setup(async () => status('READY_FOR_REVIEW'));
    await record();
    await click('Submit for transcription');
    await click('Discard');
    expect(await screen.findByRole('group', { name: 'Confirm discard' })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it('saving', async () => {
    const stages = ['READY_FOR_REVIEW'];
    const { container, api } = setup(async () => status(stages.length ? (stages.shift() as string) : 'AWAITING_SAVE')); // saving never finishes
    await record();
    await click('Submit for transcription');
    await click('Approve & save');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saving'));
    expect(api.approve).toHaveBeenCalled();
    expect(screen.getByRole('status')).not.toHaveTextContent(/Saved/); // never "saved" before Google confirms (US1 scenario 10)
    expect(await violations(container)).toEqual([]);
  });

  it('nothing was heard, and waiting for the connection', async () => {
    const silent = setup(async () => status('TRANSCRIPTION_NEEDS_ACTION', 'EMPTY_TRANSCRIPT', 'DISCARD'));
    await record();
    await click('Submit for transcription');
    expect(await screen.findByRole('button', { name: 'Discard and record again' })).toBeInTheDocument();
    expect(await violations(silent.container)).toEqual([]);
    silent.unmount();

    const offline = setup(async () => Promise.reject(new ApiError('NETWORK', 'RETRY', 0, 'No connection. Check your network and try again.')));
    await record();
    await click('Submit for transcription');
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(await violations(offline.container)).toEqual([]);
  });
});
