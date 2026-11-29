/** Progress ring; `label` is the accessible name (e.g. "2 von 3 Einheiten erledigt"). */
export function ProgressRing({
  value,
  max,
  label,
  size = 64,
}: {
  value: number;
  max: number;
  label: string;
  size?: number;
}) {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const mid = size / 2;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle className="ring-track" cx={mid} cy={mid} r={r} strokeWidth={stroke} fill="none" />
      {share > 0 && (
        <circle
          className="ring-value"
          cx={mid}
          cy={mid}
          r={r}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * share} ${c}`}
          transform={`rotate(-90 ${mid} ${mid})`}
        />
      )}
    </svg>
  );
}
