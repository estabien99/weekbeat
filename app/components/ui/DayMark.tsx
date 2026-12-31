export type DayLook = 'done' | 'planned' | 'possible' | 'open' | 'missed' | 'none';

/** One day's or session's mark: ticked = done, filled = planned, dashed = possible, question mark = over and not said yet, dash = did not happen. The words stand next to it. */
export function DayMark({ look }: { look: DayLook }) {
  return (
    <span className={`day-mark ${look}`} aria-hidden="true">
      {look === 'done' && (
        <svg width="16" height="16" viewBox="0 0 18 18">
          <path d="M3.5 9.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      )}
      {look === 'open' && '?'}
      {look === 'missed' && '–'}
    </span>
  );
}
