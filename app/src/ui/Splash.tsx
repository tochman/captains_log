import { useEffect, useState } from 'react';
import { Mark } from './Mark';

/**
 * Long enough to be seen. On a real phone the session check settles before the WebView has even
 * painted, so a splash without a minimum was never visible (found on a device, 2026-12-11).
 * Kept short (0.8 s to 2 s, owner decision 2026-12-12, spec FR-008) so the record control is
 * reachable quickly.
 */
export const SPLASH_MIN_MS = 800;
/** Upper bound when the server is slow: the app's own loading states take over after this. */
export const SPLASH_MAX_MS = 2000;
export const SPLASH_FADE_MS = 250;

/**
 * Startup splash in the Thadeus style (at least SPLASH_MIN_MS, then until ready, at most SPLASH_MAX_MS): LCARS bars around the amber mark and the app name.
 * Decorative only (aria-hidden, nothing focusable). It stops catching taps once it starts to fade.
 */
export function Splash({ ready }: { ready: boolean }) {
  const [minDone, setMinDone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [gone, setGone] = useState(false);
  const leaving = (ready && minDone) || timedOut;

  useEffect(() => {
    const min = setTimeout(() => setMinDone(true), SPLASH_MIN_MS);
    const max = setTimeout(() => setTimedOut(true), SPLASH_MAX_MS);
    return () => {
      clearTimeout(min);
      clearTimeout(max);
    };
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setGone(true), SPLASH_FADE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (gone) return null;
  return (
    <div className={`cl-splash${leaving ? ' is-leaving' : ''}`} aria-hidden="true">
      <div className="cl-splash__top">
        <span className="cl-splash__cap" />
        <span className="cl-splash__bar" />
        <span className="cl-splash__bar cl-splash__bar--dim" />
      </div>
      <div className="cl-splash__mid">
        <div className="cl-splash__arm">
          <span />
          <span />
          <span />
        </div>
        <div className="cl-splash__center">
          <Mark size={180} className="cl-mark cl-splash__mark" />
          <span className="cl-splash__name">CAPTAIN'S LOG</span>
          <div className="cl-splash__line">
            <span />
            <span />
          </div>
        </div>
      </div>
      <div className="cl-splash__bottom">
        <span className="cl-splash__foot" />
        <span className="cl-splash__bar cl-splash__bar--deep" />
        <span className="cl-splash__bar" />
      </div>
    </div>
  );
}
