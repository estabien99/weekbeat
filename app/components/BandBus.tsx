import type { ReactNode } from 'react';

/** What came on board, drawn by us; each episode has a place of its own on the bus. */
const FINDS: Record<string, ReactNode> = {
  gerda: (
    <g transform="translate(0 20)">
      <ellipse className="b-light" cx="76" cy="52" rx="6" ry="9" />
      <path className="b-line" d="M76 60v24" />
    </g>
  ),
  sheep: (
    <>
      <circle className="b-light" cx="66" cy="76" r="9" />
      <circle className="b-light" cx="78" cy="74" r="10" />
      <circle className="b-light" cx="74" cy="82" r="9" />
      <circle className="b-dark" cx="60" cy="72" r="6" />
      <path className="b-line" d="M70 88v12M80 88v12" />
    </>
  ),
  lamps: (
    <g transform="translate(0 10)">
      <path className="b-shape" d="M112 28h34v18h-34z" />
      <path className="b-light" d="M120 32h18l-4 9h-10z" />
    </g>
  ),
  polite: (
    <g transform="translate(0 8)">
      <path className="b-light" d="M106 24h46v18h-46z" />
      <path className="b-line" d="M129 42v6" />
      <path className="b-ink" d="M112 30h26M112 36h18" />
      <circle className="b-warm" cx="144" cy="35" r="4" />
    </g>
  ),
  fries: (
    <>
      <path className="b-line" d="M98 58q55 16 114 0" />
      <circle className="b-light" cx="112" cy="62" r="3" />
      <circle className="b-light" cx="132" cy="65" r="3" />
      <circle className="b-light" cx="155" cy="66" r="3" />
      <circle className="b-light" cx="178" cy="65" r="3" />
      <circle className="b-light" cx="198" cy="62" r="3" />
    </>
  ),
  owl: (
    <g transform="translate(0 8)">
      <path className="b-shape" d="M178 48V32l5 4h10l5-4v16z" />
      <circle className="b-light" cx="184" cy="38" r="3" />
      <circle className="b-light" cx="192" cy="38" r="3" />
      <path className="b-warm" d="M186 42h4l-2 4z" />
    </g>
  ),
  bus: (
    <>
      <path className="b-light" d="M232 60l4 9 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1z" />
    </>
  ),
  crowd: (
    <>
      <circle className="b-light" cx="228" cy="96" r="5" />
      <circle className="b-light" cx="244" cy="96" r="5" />
      <circle className="b-light" cx="260" cy="96" r="5" />
      <circle className="b-light" cx="276" cy="96" r="5" />
      <path className="b-line" d="M224 84l-4-8M244 82v-9M264 84l4-8" />
    </>
  ),
};

/** The tour bus with everything it has picked up so far (#218). Decoration: the list beside it says the same. */
export function BandBus({ finds }: { finds: readonly string[] }) {
  return (
    <svg className="story-art" viewBox="0 0 320 130" aria-hidden="true" focusable="false">
      <circle className="b-moon" cx="284" cy="24" r="13" />
      <path className="b-hills" d="M0 90L60 44l50 38 62-50 70 54 40-24 38 24v44H0z" />
      <path className="b-dark" d="M0 106h320v24H0z" />
      <path className="b-road" d="M0 119h320" />
      <rect className="b-warm" x="92" y="56" width="126" height="48" rx="9" />
      <path className="b-dark" d="M102 70h22v15h-22zM130 70h22v15h-22zM158 70h22v15h-22zM188 70h22v22h-22z" />
      <circle className="b-light" cx="120" cy="105" r="9" />
      <circle className="b-light" cx="192" cy="105" r="9" />
      {finds.map((f) => (
        <g key={f}>{FINDS[f]}</g>
      ))}
    </svg>
  );
}
