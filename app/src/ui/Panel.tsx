import { useId, type ReactNode } from 'react';

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="lcars-panel" aria-labelledby={id}>
      <h2 id={id} className="lcars-panel__title">
        {title}
      </h2>
      {children}
    </section>
  );
}
