import type { ReactNode } from 'react';
import { Mark } from './Mark';

/**
 * LCARS framing shared by every screen (FR-047, EPIC-06; docs/*.png): an elbow joins the header
 * bar to a segmented left rail that runs beside the content. Purely decorative: hidden from
 * assistive tech, and the rail is narrow enough to leave room at 320 px.
 */
export function LcarsFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="cl-header">
        <span className="cl-frame__elbow" aria-hidden="true" />
        <Mark size={30} />
        <h1>{title}</h1>
        <span className="cl-header__bar cl-header__bar--long" aria-hidden="true" />
      </header>
      <div className="cl-frame">
        <div className="cl-frame__rail" aria-hidden="true">
          <span className="cl-frame__segment" />
          <span className="cl-frame__segment cl-frame__segment--accent" />
          <span className="cl-frame__segment cl-frame__segment--dim" />
          <span className="cl-frame__segment" />
        </div>
        <main className="cl-main">{children}</main>
      </div>
    </>
  );
}
