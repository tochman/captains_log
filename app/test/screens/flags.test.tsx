import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Flag } from '@captains-log/shared';
import { Flags } from '../../src/screens/Flags';

const flag: Flag = { documentId: 'doc-1', flaggedAt: '2026-12-11T10:00:00.000Z', modifiedTime: '2026-12-11T09:00:00.000Z', modifiedByOwner: false, historyMayBeIncomplete: true };

function setup(list: Flag[] = [flag]) {
  const api = { flags: vi.fn(async () => list), acknowledgeFlag: vi.fn(async () => undefined) };
  const onChange = vi.fn();
  const r = render(<Flags api={api} onChange={onChange} />);
  return { api, onChange, ...r };
}

describe('Flags (US5)', () => {
  it('shows an unexpected change neutrally, with the incomplete-history note', async () => {
    const { container } = setup();
    expect(await screen.findByRole('heading', { name: /unexpected change requiring review/i })).toBeInTheDocument();
    expect(screen.getByText(/another account/i)).toBeInTheDocument();
    expect(screen.getByText(/history may be incomplete/i)).toBeInTheDocument();
    expect(screen.getByText(/saves to this document are paused/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/malicious|attack|intruder|hack/i);
  });

  it('says so when Google did not report who made the change', async () => {
    setup([{ ...flag, modifiedByOwner: null, modifiedTime: null }]);
    expect(await screen.findByText(/google did not say who made the change/i)).toBeInTheDocument();
  });

  it('"I\'ve reviewed this" acknowledges and refreshes', async () => {
    const { api, onChange } = setup();
    await userEvent.click(await screen.findByRole('button', { name: /i[’']ve reviewed this/i }));
    expect(api.acknowledgeFlag).toHaveBeenCalledWith('doc-1');
    expect(onChange).toHaveBeenCalled();
    expect(api.flags).toHaveBeenCalledTimes(2);
  });

  it('shows "I\'ve reviewed this" as busy while it is recorded (owner feedback)', async () => {
    const { api } = setup();
    let finish!: () => void;
    api.acknowledgeFlag.mockImplementationOnce(() => new Promise((r) => (finish = () => r(undefined))));
    const button = await screen.findByRole('button', { name: /i[’']ve reviewed this/i });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    await act(async () => finish());
  });

  it('renders nothing when there are no flags, and a plain error on failure', async () => {
    const { container } = setup([]);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
    const api = { flags: vi.fn(async () => Promise.reject(new Error('x'))), acknowledgeFlag: vi.fn() };
    render(<Flags api={api} onChange={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t check for unexpected changes/i);
  });
});
