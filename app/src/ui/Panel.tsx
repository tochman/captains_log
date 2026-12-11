import { useId, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** A labelled LCARS panel. Its heading sits under the screen title (h2), so it is an h3. */
export function Panel({
  title,
  icon,
  tone,
  className = '',
  children,
}: {
  title: ReactNode;
  icon?: IconName;
  /** `attention`: the amber frame the drafts use for pending entries. */
  tone?: 'attention';
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`lcars-panel ${tone ? `lcars-panel--${tone}` : ''} ${className}`.trim()} aria-labelledby={id}>
      <h3 id={id} className="lcars-panel__title">
        {icon && <Icon name={icon} size={22} />}
        <span>{title}</span>
      </h3>
      {children}
    </section>
  );
}
