import { useState, type ComponentType, type ReactNode } from 'react';
import './ui/tokens.css';
import './ui/app.css';
import { LcarsFrame } from './ui/LcarsFrame';

export type ScreenName = 'record' | 'pending' | 'account';
const LABELS: Record<ScreenName, string> = {
  record: 'Record',
  pending: 'Pending',
  account: 'Account',
};

/** Minimal shell: LCARS header + bottom navigation. Record is always the first screen (FR-008). */
export function App({
  screens,
  attention = 0,
  notice,
}: {
  screens: Record<ScreenName, ComponentType>;
  attention?: number;
  /** Account-level alerts and banners, shown inside the frame above every screen. */
  notice?: ReactNode;
}) {
  const [current, setCurrent] = useState<ScreenName>('record');
  const Screen = screens[current];
  return (
    <div className="cl-shell">
      <LcarsFrame title="Captain's Log">
        {notice}
        <Screen />
      </LcarsFrame>
      <nav className="cl-nav" aria-label="Main">
        {(Object.keys(LABELS) as ScreenName[]).map((name) => (
          <button
            key={name}
            type="button"
            className="cl-nav__item"
            aria-current={current === name ? 'page' : undefined}
            onClick={() => setCurrent(name)}
            aria-label={
              name === 'pending' && attention > 0
                ? `Pending, ${attention} need attention`
                : undefined
            }
          >
            {LABELS[name]}
            {/* Count only, never content; sits in the nav so the record control stays put (FR-039). */}
            {name === 'pending' && attention > 0 && (
              <span className="cl-badge" aria-hidden="true">
                {attention}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  );
}
