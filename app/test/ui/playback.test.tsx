import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Playback } from '../../src/ui/Playback';

const blob = () => new Blob(['fictional audio'], { type: 'audio/webm' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const audio = () => document.querySelector('audio')!;
const fire = (type: string, props: Partial<Record<'currentTime' | 'duration', number>> = {}) =>
  act(() => {
    for (const [k, v] of Object.entries(props)) Object.defineProperty(audio(), k, { value: v, configurable: true });
    audio().dispatchEvent(new Event(type));
  });

describe('recording playback', () => {
  it('loads the audio only when played, then plays, pauses and shows the time', async () => {
    const load = vi.fn(async () => blob());
    const { unmount } = render(<Playback load={load} />);
    expect(load).not.toHaveBeenCalled(); // nothing read from the phone until asked
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(load).toHaveBeenCalledOnce();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    fire('play');
    fire('loadedmetadata', { duration: 12 });
    fire('timeupdate', { currentTime: 3.4 });
    expect(screen.getByText('0:03 / 0:12')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pause recording' }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    fire('pause');
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(load).toHaveBeenCalledOnce(); // read once
    fire('ended');
    expect(screen.getByRole('button', { name: 'Play recording' })).toBeInTheDocument();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });

  it('shows only the elapsed time while the length is unknown (streamed WebM)', async () => {
    render(<Playback load={async () => blob()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    fire('loadedmetadata', { duration: Infinity });
    fire('timeupdate', { currentTime: 65 });
    expect(screen.getByText('1:05')).toBeInTheDocument();
  });

  it('says so when the recording is no longer on the phone, or cannot be played', async () => {
    const { unmount } = render(<Playback load={async () => null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(screen.getByRole('alert')).toHaveTextContent('This recording is no longer on this phone.');
    unmount();
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('decode'));
    render(<Playback load={async () => blob()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The recording could not be played.');
  });
});
