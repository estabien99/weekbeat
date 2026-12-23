import { INSTRUMENTS, type TrackNote } from '../../../core/index.ts';
import { arcPath, SLICE } from '../../trackGeometry.ts';

/**
 * The week's notes as arcs, one ring per instrument: solid when done, dashed while planned. Notes on the same day
 * and ring share the day's arc. Drawn inside an <svg>; the same facts are always given as text next to it.
 */
export function TrackRings({
  notes,
  center,
  inner,
  gap,
  width,
}: {
  notes: readonly TrackNote[];
  center: number;
  inner: number;
  gap: number;
  width: number;
}) {
  return (
    <>
      {notes.map((n) => {
        const same = notes.filter((o) => o.day === n.day && o.instrument === n.instrument);
        const r = inner + INSTRUMENTS.indexOf(n.instrument) * gap;
        // Round line ends reach half a stroke further, so the arc keeps that much distance at both ends.
        const edge = (width / 2 + 1) / r;
        const from = n.day * SLICE + (SLICE / same.length) * same.indexOf(n) + edge;
        const to = n.day * SLICE + (SLICE / same.length) * (same.indexOf(n) + 1) - edge;
        return (
          <path
            key={n.id}
            className={`ring-note ${n.instrument}`}
            d={arcPath(center, r, from, Math.max(to, from + 0.01))}
            strokeWidth={n.done ? width : width * 0.75}
            strokeDasharray={n.done ? undefined : `${width * 0.1} ${width * 1.1}`}
          />
        );
      })}
    </>
  );
}

/** A small cover of a week. Decorative: the text beside it says what the week holds. */
export function TrackCover({ notes }: { notes: readonly TrackNote[] }) {
  return (
    <svg className="track-cover" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="record" cx="50" cy="50" r="47" />
      <circle className="record-hole" cx="50" cy="50" r="5" />
      <TrackRings notes={notes} center={50} inner={14} gap={7} width={5} />
    </svg>
  );
}
