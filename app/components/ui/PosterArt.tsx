import type { ReactNode } from 'react';
import type { ActivityCategory } from '../../../core/index.ts';

const wheel = (x: number, y: number, r: number) => (
  <g key={x}>
    <circle cx={x} cy={y} r={r} className="hot" />
    <circle cx={x} cy={y} r={r * 0.78} className="page" />
    {[0, 30, 60, 90, 120, 150].map((a) => (
      <rect
        key={a}
        x={x - r * 0.8}
        y={y - 2}
        width={r * 1.6}
        height={4}
        className="deep"
        transform={`rotate(${a} ${x} ${y})`}
      />
    ))}
    <circle cx={x} cy={y} r={r * 0.16} className="hot" />
  </g>
);

const peaks = (snow: boolean) => (
  <>
    <circle cx="146" cy="44" r="30" className="deep" />
    <path d="M-10 170L84 34l64 88 44-52 112 100z" className="hot" />
    <path d="M84 34l64 88-24 48H70z" className="deep" />
    <path d="M192 70l112 100H200z" className="deep" />
    {snow &&
      [
        [24, 24],
        [46, 78],
        [226, 28],
        [262, 74],
        [300, 116],
        [340, 142],
      ].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" className="deep" />)}
  </>
);

const waves = [0, 44, 88].map((y, i) => (
  <path
    key={y}
    d={`M-40 ${y + 40}${'q24 -30 48 0t48 0'.repeat(5)}v24${'q-24 30 -48 0t-48 0'.repeat(5)}z`}
    className={i === 1 ? 'deep' : 'hot'}
  />
));

/** Cut-paper shapes, one motif per kind of activity. Drawn for Weekbeat. */
const ART: Record<ActivityCategory, ReactNode> = {
  climbing: (
    <>
      <g className="hot">
        <path d="M-30 26C10-10 78-14 112 20c30 30 22 74-14 92-40 20-96 34-128 6z" />
        <path d="M150 96c26-22 74-26 98-2 20 20 12 50-14 60-30 12-74 12-92-8-14-16-10-36 8-50z" />
        <path d="M300 44c30-18 86-20 110 6v96c-34 22-96 16-118-14-20-28-18-70 8-88z" />
      </g>
      <g className="deep">
        <path d="M-30 90C10 114 78 96 121 64c-2 22-10 38-23 48-40 20-96 34-128 6z" />
        <path d="M140 128c34 16 84 12 118-14 0 18-8 34-24 40-30 12-74 12-92-8-4-6-4-12-2-18z" />
        <path d="M284 98c36 22 90 20 126 0v48c-34 22-96 16-118-14-6-10-8-22-8-34z" />
      </g>
      <g className="page">
        <circle cx="46" cy="48" r="9" />
        <circle cx="200" cy="112" r="8" />
        <circle cx="346" cy="76" r="9" />
      </g>
    </>
  ),
  cycling: [wheel(92, 88, 78), wheel(300, 88, 78)],
  endurance: peaks(false),
  snow: peaks(true),
  strength: (
    <>
      <rect x="60" y="76" width="270" height="18" className="deep" />
      {[96, 262].map((x) => (
        <rect key={x} x={x} y="20" width="32" height="130" className="hot" />
      ))}
      {[62, 296].map((x) => (
        <rect key={x} x={x} y="40" width="32" height="90" className="deep" />
      ))}
    </>
  ),
  hiit: [20, 150, 280].map((x, i) => (
    <path
      key={x}
      d={`M${x + 58} 4L${x} 96h36L${x + 20} 166L${x + 92} 66H${x + 52}z`}
      className={i % 2 ? 'deep' : 'hot'}
    />
  )),
  mobility: (
    <>
      {[84, 60, 36].map((r, i) => (
        <path
          key={r}
          d={`M${195 - r * 2} 166a${r * 2} ${r * 1.8} 0 0 1 ${r * 4} 0z`}
          className={i % 2 ? 'page' : 'hot'}
        />
      ))}
      <path d="M20 160h350v8H20z" className="deep" />
    </>
  ),
  swimming: waves,
  water: waves,
  // A punching bag, hit.
  combat: (
    <g transform="rotate(-14 195 0)">
      <rect x="192" y="-20" width="6" height="50" className="deep" />
      <rect x="158" y="26" width="74" height="136" rx="14" className="hot" />
      <rect x="158" y="52" width="74" height="12" className="deep" />
      <rect x="158" y="122" width="74" height="12" className="deep" />
    </g>
  ),
  dance: (
    <>
      <rect x="192" y="0" width="6" height="24" className="deep" />
      <circle cx="195" cy="92" r="72" className="hot" />
      <path
        d="M123 92h144M133 56h124M133 128h124M195 20v144M195 20c-52 40-52 104 0 144M195 20c52 40 52 104 0 144"
        className="line"
      />
    </>
  ),
  ball: (
    <>
      <path d="M0 158h390v8H0z" className="deep" />
      <circle cx="250" cy="84" r="72" className="hot" />
      <path d="M188 48c44 20 60 60 44 106M312 48c-40 16-60 50-46 106" className="line" />
      <path d="M10 60h120M40 92h110M20 124h90" className="line" />
    </>
  ),
  // A row of pennants over the ground, for everything from riding to archery.
  other: (
    <>
      <path d="M0 158h390v8H0z" className="deep" />
      <path d="M-10 22c130 34 270 34 410 0" className="line" />
      {[22, 98, 174, 250, 326].map((x, i) => (
        <path key={x} d={`M${x} 40h52l-26 ${i % 2 ? 62 : 84}z`} className={i % 2 ? 'page' : 'hot'} />
      ))}
    </>
  ),
};

export function PosterArt({ kind }: { kind: ActivityCategory }) {
  return (
    <svg className="poster-art" viewBox="0 0 390 170" aria-hidden="true">
      {ART[kind]}
    </svg>
  );
}
