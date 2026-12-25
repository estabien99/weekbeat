/** How far along a few steps are, for a teal card; `label` says it in words. */
export function StepBars({ n, of, label }: { n: number; of: number; label: string }) {
  return (
    <div className="step-bars">
      <p className="sr-only">{label}</p>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i < n ? 'on' : undefined} aria-hidden="true" />
      ))}
    </div>
  );
}
