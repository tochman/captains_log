import { useState, type ComponentType, type ReactNode } from 'react';
import type { Me } from '@captains-log/shared';
import '@fontsource/antonio/600.css';
import '@fontsource/antonio/700.css';
import './ui/tokens.css';
import './ui/app.css';
import { LcarsFrame } from './ui/LcarsFrame';
import { Icon, type IconName } from './ui/Icon';

export type ScreenName = 'record' | 'journal' | 'settings';
const ITEMS: Record<ScreenName, { label: string; icon: IconName }> = {
  record: { label: 'Record', icon: 'mic' },
  journal: { label: 'Journal', icon: 'journal' },
  settings: { label: 'Settings', icon: 'settings' },
};

/** Shell: LCARS header and frame, bottom navigation. Record is always the first screen (FR-008). */
export function App({
  screens,
  attention = 0,
  notice,
  owner = null,
  googleStatus,
}: {
  screens: Record<ScreenName, ComponentType>;
  attention?: number;
  /** Account-level alerts and banners, shown inside the frame above every screen. */
  notice?: ReactNode;
  /** The owner's Google display name, shown in the header. */
  owner?: string | null;
  /** Drives the green badge beside the owner name; the destination card lives in Settings. */
  googleStatus?: Me['google']['status'];
}) {
  const [current, setCurrent] = useState<ScreenName>('record');
  const Record = screens.record;
  const Other = current === 'record' ? null : screens[current];
  return (
    <div className="cl-shell" data-screen={current}>
      <LcarsFrame title="Captain's Log" owner={owner} googleStatus={googleStatus}>
        {notice}
        {/* Record stays mounted while Journal or Settings is shown: leaving it must not orphan a
            recording in progress or drop one that was stopped and not yet submitted. The others
            are built afresh on every visit, so their lists reload. */}
        <div className="cl-slot" hidden={current !== 'record'}>
          <Record />
        </div>
        {Other && (
          <div className="cl-slot" key={current}>
            <Other />
          </div>
        )}
      </LcarsFrame>
      <nav className="cl-nav" aria-label="Main">
        {(Object.keys(ITEMS) as ScreenName[]).map((name) => (
          <button
            key={name}
            type="button"
            className="cl-nav__item"
            aria-current={current === name ? 'page' : undefined}
            onClick={() => setCurrent(name)}
            aria-label={name === 'journal' && attention > 0 ? `Journal, ${attention} need attention` : undefined}
          >
            <Icon name={ITEMS[name].icon} size={24} />
            <span>{ITEMS[name].label}</span>
            {/* Count only, never content; sits in the nav so the record control stays put (FR-039). */}
            {name === 'journal' && attention > 0 && (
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
