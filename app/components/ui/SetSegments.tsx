/**
 * Sets of a day as segments: filled = done. The label carries the meaning, the shapes only echo it. `pulse` is the
 * number of a set just added: that segment gets a short, calm swell (CSS; none with reduced motion).
 */
export function SetSegments({
  done,
  target,
  label,
  pulse,
}: {
  done: number;
  target: number;
  label: string;
  pulse?: number;
}) {
  return (
    <div className="segs" role="img" aria-label={label}>
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className={i < done ? (pulse === i + 1 ? 'seg on pulse' : 'seg on') : 'seg'} aria-hidden="true" />
      ))}
    </div>
  );
}
