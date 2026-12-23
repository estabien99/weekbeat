/** Drawing helpers for the track's disc (#138): seven equal slices, Monday first, clockwise from the top. */

/** One day of seven, in radians. */
export const SLICE = (Math.PI * 2) / 7;

/** A point on the ring as "x y"; 0 is the top, going clockwise. */
export function onRing(center: number, radius: number, angle: number): { x: number; y: number } {
  return { x: center + radius * Math.sin(angle), y: center - radius * Math.cos(angle) };
}
const p = (c: number, r: number, a: number) => {
  const { x, y } = onRing(c, r, a);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
};
export const arcPath = (c: number, r: number, a: number, b: number) => `M${p(c, r, a)}A${r} ${r} 0 0 1 ${p(c, r, b)}`;

/** One day's slice of the disc, between two radii. */
export const slicePath = (c: number, day: number, inner: number, outer: number) =>
  `M${p(c, inner, day * SLICE)}L${p(c, outer, day * SLICE)}A${outer} ${outer} 0 0 1 ${p(c, outer, (day + 1) * SLICE)}` +
  `L${p(c, inner, (day + 1) * SLICE)}A${inner} ${inner} 0 0 0 ${p(c, inner, day * SLICE)}Z`;
export const dayAngle = (day: number) => (day + 0.5) * SLICE;
