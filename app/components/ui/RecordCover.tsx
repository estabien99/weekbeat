import type { ReactNode } from 'react';
import type { ActivityType, Path } from '../../../core/index.ts';
import { activityCatalogue } from '../../../knowledge/index.ts';
import type { CrateRecord } from '../../crate.ts';

/** Simple drawings in the colours of the look; the title below says what the record is. */
const ART: Record<string, ReactNode> = {
  // Someone in a push-up.
  strength: (
    <>
      <path className="line" d="M16 88L78 64M74 66L80 92" />
      <circle className="ink" cx="94" cy="56" r="10" />
      <path className="ink" d="M0 98H120V120H0Z" />
    </>
  ),
  // On one leg, arms out.
  balance: (
    <>
      <circle className="ink" cx="60" cy="24" r="10" />
      <path className="line" d="M60 38V70L60 102M28 50H92M60 70L84 84 76 98" />
      <path className="ink" d="M0 104H120V120H0Z" />
    </>
  ),
  // Sitting, reaching for the feet.
  mobility: (
    <>
      <path className="line" d="M32 92H102V78M32 92L44 58M46 62L86 78" />
      <circle className="ink" cx="52" cy="38" r="11" />
      <path className="ink" d="M0 101H120V120H0Z" />
    </>
  ),
  // A jump with the rope.
  endurance: (
    <>
      <path className="thin" d="M30 60C22 -6 98 -6 90 60 96 122 24 122 30 60" />
      <circle className="ink" cx="60" cy="36" r="9" />
      <path className="line" d="M60 48V74L52 92M60 74L68 92M34 60L60 54 86 60" />
    </>
  ),
  // On the way, with a stick.
  walk: (
    <>
      <circle className="ink" cx="56" cy="22" r="10" />
      <path className="line" d="M56 38L52 68 66 84 70 102M52 68L42 84 34 102M56 44L72 60 84 58" />
      <path className="thin" d="M84 52L92 104" />
      <path className="ink" d="M0 104H120V120H0Z" />
    </>
  ),
  // Both feet off the ground.
  run: (
    <>
      <circle className="ink" cx="74" cy="22" r="10" />
      <path className="line" d="M68 38L54 64 74 76 66 96M54 64L42 82 20 80M68 40L46 42 36 56M68 42L82 56 96 48" />
      <path className="ink" d="M0 108H120V120H0Z" />
    </>
  ),
  // Up the stairs.
  stairs: (
    <>
      <path className="ink" d="M0 120V104H30V86H60V68H90V50H120V120Z" />
      <circle className="ink" cx="48" cy="18" r="9" />
      <path className="line" d="M46 32L42 54 58 60M42 54L34 78M46 36L62 42" />
    </>
  ),
  // The sign for a break, on a disc.
  pause: (
    <>
      <circle className="disc" cx="60" cy="60" r="46" />
      <path className="light-fill" d="M42 38H54V82H42ZM66 38H78V82H66Z" />
    </>
  ),
  // The same groove every week.
  routine: (
    <>
      <circle className="disc" cx="60" cy="60" r="46" />
      <path className="thin light" d="M60 30A30 30 0 1 1 30 60" />
      <circle className="light-fill" cx="60" cy="60" r="10" />
    </>
  ),
  story: (
    <>
      <path className="ink" d="M0 78H120V120H0Z" />
      <path className="light-fill" d="M52 120L58 78H62L68 120Z" />
      <path className="ink" d="M34 44H86V74H34Z" />
      <path className="light-fill" d="M40 50H56V60H40ZM64 50H80V60H64Z" />
      <circle className="ink" cx="46" cy="76" r="6" />
      <circle className="ink" cx="74" cy="76" r="6" />
    </>
  ),
  big: (
    <>
      <circle className="light-fill" cx="92" cy="28" r="13" />
      <path className="ink" d="M0 104L44 34 66 70 80 52 120 104V120H0Z" />
      <path className="line" d="M44 34V12" />
      <path className="light-fill" d="M46 12L66 19 46 26Z" />
    </>
  ),
  // Once around the sun.
  year: (
    <>
      <circle className="thin" cx="60" cy="60" r="42" />
      <path className="line" d="M60 18A42 42 0 0 1 98 78" />
      <circle className="ink" cx="98" cy="78" r="9" />
      <circle className="light-fill" cx="60" cy="60" r="15" />
    </>
  ),
  // Tally marks, five by five.
  number: (
    <>
      <path className="thin" d="M20 32V88M33 32V88M46 32V88M59 32V88M82 32V88M98 32V88" />
      <path className="thin light" d="M10 80L69 40" />
    </>
  ),
  block: (
    <>
      <path className="ink" d="M18 72H42V102H18ZM48 54H72V102H48ZM78 30H102V102H78Z" />
      <path className="line" d="M10 106H110" />
    </>
  ),
  meet: (
    <>
      <circle className="ink" cx="40" cy="42" r="13" />
      <circle className="light-fill" cx="80" cy="42" r="13" />
      <path className="ink" d="M16 104C16 48 64 48 64 104Z" />
      <path className="light-fill" d="M56 104C56 48 104 48 104 104Z" />
    </>
  ),
  track: (
    <>
      <circle className="disc" cx="60" cy="60" r="48" />
      <circle className="thin light" cx="60" cy="60" r="34" />
      <circle className="thin light" cx="60" cy="60" r="24" />
      <circle className="light-fill" cx="60" cy="60" r="11" />
    </>
  ),
  song: (
    <>
      <path className="line" d="M42 90V32L88 22V80" />
      <circle className="ink" cx="32" cy="90" r="12" />
      <circle className="ink" cx="78" cy="80" r="12" />
    </>
  ),
  // Sports, one drawing for each kind.
  cycling: (
    <>
      <circle className="thin" cx="32" cy="78" r="20" />
      <circle className="thin" cx="88" cy="78" r="20" />
      <path className="thin" d="M32 78L48 48H78L60 78H32M48 48L60 78M88 78L76 38H88M42 48H54" />
    </>
  ),
  hiit: <path className="ink" d="M68 10L28 68H56L46 110 92 48H62Z" />,
  swimming: (
    <>
      <circle className="ink" cx="86" cy="46" r="11" />
      <path className="line" d="M22 62L48 38 72 62" />
      <path className="thin" d="M8 82Q22 70 34 82T60 82 86 82 112 82M8 100Q22 88 34 100T60 100 86 100 112 100" />
    </>
  ),
  climbing: (
    <>
      <path className="ink" d="M84 0H120V120H72L80 84 66 60 86 30Z" />
      <circle className="ink" cx="46" cy="38" r="10" />
      <path className="line" d="M46 52L44 78M46 54L74 34M44 78L68 72M44 78L36 104" />
    </>
  ),
  combat: (
    <>
      <path className="ink" d="M34 44Q34 20 60 20T88 46V76H42V66Q26 66 26 54T34 44Z" />
      <path className="light-fill" d="M42 82H88V100H42Z" />
    </>
  ),
  dance: (
    <>
      <circle className="ink" cx="62" cy="22" r="10" />
      <path className="line" d="M62 36L58 66M30 30L60 44 92 54M58 66L34 82 40 104M58 66L84 80 94 104" />
    </>
  ),
  ball: (
    <>
      <circle className="ink" cx="60" cy="60" r="40" />
      <path className="thin light" d="M60 20V100M20 60H100M32 32Q60 60 32 88M88 32Q60 60 88 88" />
    </>
  ),
  snow: <path className="thin" d="M60 14V106M20 37L100 83M20 83L100 37M48 22L60 34 72 22M48 98L60 86 72 98" />,
  water: (
    <>
      <path className="ink" d="M56 14V74H20Z" />
      <path className="light-fill" d="M64 26V74H92Z" />
      <path className="ink" d="M16 80H104L90 100H30Z" />
    </>
  ),
  other: <path className="ink" d="M60 14L73 46 108 48 81 70 90 104 60 85 30 104 39 70 12 48 47 46Z" />,
};
/** Walking and running are told apart from the rest of their kind. */
const WAYS: Record<string, string> = {
  walk: 'brisk-walking hiking day-hike trekking nordic-walking race-walking dog-walking',
  run: 'jogging trail-running orienteering',
  stairs: 'stair-climbing',
};
function sportArt(activity: ActivityType): string {
  const way = Object.keys(WAYS).find((w) => WAYS[w]!.split(' ').includes(activity.id));
  return way ?? activity.category;
}

/** A routine shows what its sessions are. */
function routineArt(path: Path): string {
  const { goal } = path.steps[0]!;
  if (path.kind === 'micro') return path.id === 'stair-snacks' ? 'stairs' : 'pause';
  if (goal.kind === 'minutes') return goal.categories?.[0] ?? 'routine';
  if (goal.kind !== 'days') return 'routine';
  const first = activityCatalogue.find((a) => a.id === goal.activityIds?.[0]);
  return goal.categories?.[0] ?? (first ? sportArt(first) : 'routine');
}

const GROUNDS = 3;

/** `drawing`: for what is a record without its own page, like a short break. */
export type Cover = CrateRecord | { id: string; drawing: string };

export function RecordCover({ record }: { record: Cover }) {
  const art =
    'drawing' in record
      ? record.drawing
      : record.kind === 'journey'
        ? record.journey.area
        : record.kind === 'sport'
          ? sportArt(record.activity)
          : record.kind === 'routine'
            ? routineArt(record.path)
            : record.kind;
  // Always the same ground for the same record.
  const ground = [...record.id].reduce((n, c) => n + c.charCodeAt(0), 0) % GROUNDS;
  return (
    <svg className={`record-cover ground-${ground}`} viewBox="0 0 120 120" aria-hidden="true">
      <rect width="120" height="120" />
      {ART[art] ?? ART.routine}
    </svg>
  );
}
