/** The screen's title tab under the header ("TODAY", "REVIEW ENTRY"…), with optional meta text. */
export function ScreenTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="cl-screen-title">
      <h2>{title}</h2>
      {meta && <span className="cl-screen-title__meta">{meta}</span>}
    </div>
  );
}
