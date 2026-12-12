import type { ReactNode } from 'react';
import type { Me } from '@captains-log/shared';
import { Icon } from './Icon';
import { Mark } from './Mark';

/**
 * LCARS framing shared by every screen (FR-047, EPIC-06; the UI drafts in docs/*.png): a header
 * with the condensed title and a bar, a second line with the owner's name (or the subtitle), then a thick
 * elbowed rail running down beside the content. The rail and bars are decorative.
 *
 * Google Docs is shown only as a small green badge beside the owner's name; the destination card
 * with its connect action stays in Settings (owner request, 2026-12-12).
 */
export function LcarsFrame({
  title,
  owner,
  googleStatus,
  children,
}: {
  title: string;
  owner?: string | null;
  googleStatus?: Me['google']['status'];
  children: ReactNode;
}) {
  const googleConnected = googleStatus === 'CONNECTED';
  return (
    <>
      <header className="cl-header">
        <span className="cl-header__cap" aria-hidden="true" />
        <div className="cl-header__titles">
          <div className="cl-header__row">
            <Mark size={26} />
            <h1>{title}</h1>
          </div>
        </div>
        <span className="cl-header__pill" aria-hidden="true" />
        {!owner && <p className="cl-header__subtitle">Personal journal · Voice first</p>}
        {owner && (
          <p className="cl-header__owner">
            <span className="cl-header__owner-name" title={owner}>
              {owner}
            </span>
            {googleConnected && (
              <span
                className="cl-header__google"
                role="img"
                aria-label="Google Docs connected"
                title="Google Docs connected"
              >
                <Icon name="check" size={14} />
              </span>
            )}
          </p>
        )}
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
