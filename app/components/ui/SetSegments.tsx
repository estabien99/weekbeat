/** Sets of a day as segments: filled = done. The label carries the meaning, the shapes only echo it. */
export function SetSegments({ done, target, label }: { done: number; target: number; label: string }) {
  return (
    <div className="segs" role="img" aria-label={label}>
      {Array.from({ length: target }, (_, i) => (
        <span key={i} className={i < done ? 'seg on' : 'seg'} aria-hidden="true" />
      ))}
    </div>
  );
}
