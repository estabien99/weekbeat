import type { ReactNode } from 'react';

/** The evidence, drawn by us around the middle of its card; `slot` is the episode it comes from. */
const FINDS: Record<string, { slot: number; art: ReactNode }> = {
  crumb: {
    slot: 0,
    art: (
      <>
        <path className="b-warm" d="M-11 4q-2-12 9-12 13 0 13 10 0 8-11 8-10 0-11-6z" />
        <path className="b-ink" d="M-4-2h1M3-3h1M0 4h1M6 3h1" />
      </>
    ),
  },
  paw: {
    slot: 0,
    art: (
      <>
        <ellipse className="b-dark" cx="0" cy="5" rx="8" ry="6" />
        <circle className="b-dark" cx="-9" cy="-3" r="3" />
        <circle className="b-dark" cx="-3" cy="-8" r="3" />
        <circle className="b-dark" cx="4" cy="-8" r="3" />
        <circle className="b-dark" cx="10" cy="-3" r="3" />
      </>
    ),
  },
  suitcase: {
    slot: 1,
    art: (
      <>
        <path className="b-ink" d="M-11-8l5 4M11-8l-5 4" />
        <circle className="b-warm" cx="0" cy="2" r="11" />
        <path className="b-ink" d="M0-4v6h5" />
      </>
    ),
  },
  tea: {
    slot: 1,
    art: (
      <>
        <path className="b-shape" d="M-11-3h18v8q0 6-6 6h-6q-6 0-6-6z" />
        <path className="b-ink" d="M7 0q7 0 5 5-1 3-6 2M-6-7q3-3 0-6M1-7q3-3 0-6" />
      </>
    ),
  },
  dance: {
    slot: 2,
    art: (
      <>
        <path className="b-warm" d="M-12-10h24v20h-24z" />
        <path className="b-ink" d="M-7-4h14M-7 1h14M-7 6h7" />
      </>
    ),
  },
  cloak: { slot: 2, art: <path className="b-ink" d="M0-4q0-3 3-4 1-4-3-4t-3 3M0-4l14 11h-28z" /> },
  contract: {
    slot: 3,
    art: (
      <>
        <path className="b-ink" d="M-11-9h16M-11-4h16M-11 1h10" />
        <circle className="b-warm" cx="6" cy="6" r="6" />
      </>
    ),
  },
  chair: {
    slot: 3,
    art: (
      <>
        <path className="b-warm" d="M-14-13L-9-15Q-6 3 13 1L14 5Q-11 9-14-13z" />
        <path className="b-ink" d="M-13-14L8 14M14 1L-10 14M-15-14h7" />
      </>
    ),
  },
};
const X = [118, 176, 234, 292];

/** The town clock and the pinned evidence of "Wer hat den Takt geklaut?" (#210). The list beside it says the same. */
export function CaseBoard({ finds }: { finds: readonly string[] }) {
  return (
    <svg className="story-art" viewBox="0 0 330 130" aria-hidden="true" focusable="false">
      <path className="b-hills" d="M0 130V92h18V78h22v52zM76 130V84h26v46z" />
      <path className="b-shape" d="M30 130V44l24-26 24 26v86z" />
      <circle className="b-light" cx="54" cy="58" r="16" />
      {/* Back at four once the last piece is found; until then the hands hang. */}
      <path className="b-ink" d={finds.length === 4 ? 'M54 58V46M54 58l8 5' : 'M54 58l-5 11M54 58l6 9'} />
      <path className="b-line" d="M96 34q112 16 228 0" />
      {X.map((x, slot) => {
        const find = finds.map((f) => FINDS[f]).find((f) => f?.slot === slot);
        return (
          <g key={x} transform={`translate(${x} 72)`}>
            <path className="b-line" d="M0-32v8" />
            <rect className={find ? 'b-light' : 'b-empty'} x="-23" y="-25" width="46" height="50" rx="4" />
            {find?.art}
          </g>
        );
      })}
    </svg>
  );
}
