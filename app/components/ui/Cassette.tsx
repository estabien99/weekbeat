const reel = (x: number, r: number) => (
  <g key={x}>
    <circle cx={x} cy="44" r={r} className="tape" />
    <circle cx={x} cy="44" r={r - 6} className="groove" />
    <circle cx={x} cy="44" r="18" className="paper" />
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <rect key={a} x={x - 3} y="29" width="6" height="8" className="shell" transform={`rotate(${a} ${x} 44)`} />
    ))}
  </g>
);

/** The lower half of a cassette: the coloured label with the window and its two reels, and the foot. */
export function Cassette() {
  return (
    <svg className="cassette" viewBox="0 0 322 144" aria-hidden="true">
      <rect width="322" height="9" className="stripe" />
      <path d="M0 8h322v80a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8z" className="hot" />
      <rect x="44" y="14" width="234" height="60" rx="30" className="shell" />
      <clipPath id="cassette-window">
        <rect x="48" y="18" width="226" height="52" rx="26" />
      </clipPath>
      <g clipPath="url(#cassette-window)">
        <rect x="44" y="14" width="234" height="60" className="window" />
        {[reel(88, 44), reel(234, 34)]}
      </g>
      <path d="M52 144l12-36h194l12 36z" className="foot" />
      <g className="holes">
        <circle cx="90" cy="128" r="6" />
        <circle cx="232" cy="128" r="6" />
        <rect x="128" y="123" width="10" height="10" />
        <rect x="184" y="123" width="10" height="10" />
      </g>
    </svg>
  );
}
