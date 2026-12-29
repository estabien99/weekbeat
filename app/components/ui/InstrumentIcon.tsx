import type { ReactNode } from 'react';
import type { Instrument } from '../../../core/index.ts';

const BAND: Record<Instrument, ReactNode> = {
  bass: (
    <>
      <circle cx="46" cy="62" r="19" />
      <circle cx="46" cy="42" r="13" />
      <path className="line" d="M46 44V6M38 6H54" strokeWidth="7" />
      <circle className="hole" cx="46" cy="58" r="6" />
    </>
  ),
  drums: (
    <>
      <circle cx="46" cy="58" r="23" />
      <circle className="hole" cx="46" cy="58" r="13" />
      <path d="M8 34H32V50H8ZM60 34H84V50H60Z" />
      <path className="line" d="M2 20H26M66 20H90M14 20V34M78 20V34" strokeWidth="4" />
    </>
  ),
  melody: (
    <>
      <path d="M15 34H77V44H15ZM31 30V16H59V30Z" />
      <path className="line" d="M23 44L17 82M69 44L75 82" strokeWidth="5" />
      <path className="line hole" d="M24 34V40M35 34V40M46 34V40M57 34V40M68 34V40" strokeWidth="3" />
    </>
  ),
  synth: (
    <>
      <path d="M13 22H79V48H13Z" />
      <path className="hole" d="M19 38H73V43H19Z" />
      <circle className="hole" cx="24" cy="30" r="3" />
      <circle className="hole" cx="34" cy="30" r="3" />
      <path className="line" d="M25 48L65 82M65 48L25 82" strokeWidth="5" />
    </>
  ),
  percussion: (
    <>
      <path d="M22 40H42L38 78H26ZM50 40H70L66 78H54Z" />
      <path className="line" d="M20 38H44M48 38H72" strokeWidth="6" />
    </>
  ),
};

/** The same kinds of movement without music: a run, a dumbbell, a stretch, a ball and a short pause. */
const PLAIN: Record<Instrument, ReactNode> = {
  bass: (
    <>
      <circle cx="54" cy="14" r="9" />
      <path className="line" d="M50 28L42 52L58 62L54 82M42 52L26 68M28 38L48 30L64 42" strokeWidth="9" />
    </>
  ),
  drums: <path className="line" d="M26 46H66M24 26V66M68 26V66M12 36V56M80 36V56" strokeWidth="10" />,
  melody: (
    <>
      <circle cx="36" cy="24" r="9" />
      <path className="line" d="M18 74H78M22 70L32 42L62 58" strokeWidth="9" />
    </>
  ),
  synth: (
    <>
      <circle cx="46" cy="46" r="30" />
      <path className="line hole" d="M22 28C44 36 44 58 24 68M70 28C48 36 48 58 68 68" strokeWidth="4" />
    </>
  ),
  percussion: (
    <>
      <circle className="line" cx="46" cy="46" r="29" strokeWidth="8" />
      <path className="line" d="M46 28V46L58 54" strokeWidth="8" />
    </>
  ),
};

/** One of the five places on the stage as a small picture, in the current text colour. */
export function InstrumentIcon({ place, plain }: { place: Instrument; plain: boolean }) {
  return (
    <svg className="instrument-icon" viewBox="0 0 92 86" aria-hidden="true">
      {(plain ? PLAIN : BAND)[place]}
    </svg>
  );
}
