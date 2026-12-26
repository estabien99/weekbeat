/** How far along a few steps are, for a teal card; `label` says it in words. */
export function StepBars({
  n,
  of,
  label,
  visible = false,
}: {
  n: number;
  of: number;
  label: string;
  /** Shows the words too. */
  visible?: boolean;
}) {
  return (
    <div>
      <p className={visible ? 'step-label' : 'sr-only'}>{label}</p>
      <div className="step-bars" aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={i < n ? 'on' : undefined} />
        ))}
      </div>
    </div>
  );
}
