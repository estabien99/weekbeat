/** Where a pad lies on the desk. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const middle = (b: Box) => (b.left + b.right) / 2;
/** Room beside a pad, half of the gap between two. */
const BESIDE = 6;

/**
 * The way of a cable from the bottom of one pad to the top of another further down. Pads in between are not part of it,
 * so it passes them through the gaps, never behind them.
 */
export function cablePath(from: Box, to: Box, pads: readonly Box[]): string {
  const lines = new Map<number, Box[]>();
  for (const p of pads) {
    if (p.top < from.bottom || p.bottom > to.top) continue;
    const top = Math.round(p.top);
    lines.set(top, [...(lines.get(top) ?? []), p]);
  }
  let [x, y] = [middle(from), from.bottom];
  const parts = [`M${x} ${y}`];
  const go = (u: number, v: number) => {
    const bend = Math.min(40, (v - y) / 2);
    parts.push(`C${x} ${y + bend} ${u} ${v - bend} ${u} ${v}`);
    [x, y] = [u, v];
  };
  for (const [, line] of [...lines].sort((a, b) => a[0] - b[0])) {
    const free = (at: number) => line.every((p) => at <= p.left - BESIDE || at >= p.right + BESIDE);
    const near = (a: number, b: number) => cost(a) - cost(b);
    const cost = (at: number) => Math.abs(at - x) + Math.abs(at - middle(to));
    const sorted = [...line].sort((a, b) => a.left - b.left);
    const at = [x, middle(to), ...sorted.map((p) => p.right + BESIDE)].filter(free).sort(near)[0]!;
    go(at, Math.min(...line.map((p) => p.top)));
    const bottom = Math.max(...line.map((p) => p.bottom));
    parts.push(`L${at} ${bottom}`);
    y = bottom;
  }
  go(middle(to), to.top);
  return parts.join('');
}

/** How high the line between two places of the stage swings above them. */
const SWING = 28;

/** The line that joins two places: in a swing above them, or from the upper to the lower one where they wrap. */
export function tiePath(a: Box, b: Box, all: readonly Box[]): string {
  if (a.bottom <= b.top) return cablePath(a, b, all);
  if (b.bottom <= a.top) return cablePath(b, a, all);
  const y = Math.min(a.top, b.top);
  return `M${middle(a)} ${y}C${middle(a)} ${y - SWING} ${middle(b)} ${y - SWING} ${middle(b)} ${y}`;
}
