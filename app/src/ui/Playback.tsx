import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Plays a recording kept on the phone. The audio is read only when the owner presses play, and
 * the object URL is released on unmount. MediaRecorder WebM often has no known length: then only
 * the elapsed time is shown.
 */
export function Playback({ load }: { load: () => Promise<Blob | null> }) {
  const ref = useRef<HTMLAudioElement>(null);
  const url = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void (url.current && URL.revokeObjectURL(url.current)), []);

  async function toggle() {
    const el = ref.current!;
    if (playing) return el.pause();
    setError(null);
    if (!url.current) {
      const blob = await load();
      if (!blob) return setError('This recording is no longer on this phone.');
      url.current = URL.createObjectURL(blob);
      el.src = url.current;
    }
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setError('The recording could not be played.');
    }
  }

  return (
    <div className="cl-playback">
      <button type="button" className="cl-playback__toggle" onClick={() => void toggle()}>
        <Icon name={playing ? 'pause' : 'play'} />
        <span>{playing ? 'Pause recording' : 'Play recording'}</span>
      </button>
      <span className="cl-playback__time">{length ? `${time(at)} / ${time(length)}` : time(at)}</span>
      <audio
        ref={ref}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => (setPlaying(false), setAt(0))}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : null)}
      />
      {error && (
        <p role="alert" className="cl-error">
          {error}
        </p>
      )}
    </div>
  );
}
