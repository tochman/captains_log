import type { ReactNode } from 'react';
import { Mark } from './Mark';

/**
 * LCARS framing shared by every screen (FR-047, EPIC-06; the UI drafts in docs/*.png): a header
 * with the condensed title, the owner's name (or the subtitle) and a segmented bar, then a thick
 * elbowed rail running down beside the content. The rail and bars are decorative.
 */
export function LcarsFrame({ title, owner, children }: { title: string; owner?: string | null; children: ReactNode }) {
  return (
    <>
      <header className="cl-header">
        <span className="cl-header__cap" aria-hidden="true" />
        <div className="cl-header__titles">
          <div className="cl-header__row">
            <Mark size={26} />
            <h1>{title}</h1>
          </div>
          {!owner && <p className="cl-header__subtitle">Personal journal · Voice first</p>}
        </div>
        {owner && <p className="cl-header__owner">{owner}</p>}
        <span className="cl-header__pill" aria-hidden="true" />
      </header>
      <div className="cl-frame">
        <div className="cl-frame__rail" aria-hidden="true">
          <span className="cl-frame__segment cl-frame__segment--elbow" />
          <span className="cl-frame__segment cl-frame__segment--accent" />
          <span className="cl-frame__segment cl-frame__segment--dim" />
          <span className="cl-frame__segment cl-frame__segment--foot" />
        </div>
        <main className="cl-main">{children}</main>
      </div>
    </>
  );
}
