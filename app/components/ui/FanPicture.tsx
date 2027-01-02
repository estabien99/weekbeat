import type { ReactNode } from 'react';
import type { FanId } from '../../../core/index.ts';

function Eye({ x, y, r = 2.6 }: { x: number; y: number; r?: number }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="#0f1d5c" />
      <circle cx={x - 0.8} cy={y - 0.9} r="0.9" fill="#fff" />
    </>
  );
}

/** Drawn by us, in colours of their own: a fan looks the same in every look of the app. */
const PICTURES: Record<FanId, ReactNode> = {
  gerda: (
    <>
      <path d="M32 42C31 30 31 20 33 8" stroke="#2f9e7a" strokeWidth="3" fill="none" />
      <path d="M32 34C20 34 11 27 9 15c13-1 22 6 23 19z" fill="#5fe0b5" />
      <path d="M32 34C27 26 19 19 9 15" stroke="#2f9e7a" strokeWidth="1.6" fill="none" />
      <path d="M33 27C34 15 43 8 56 9c0 12-9 20-23 18z" fill="#45c79d" />
      <path d="M33 27c6-8 13-13 23-18" stroke="#2f9e7a" strokeWidth="1.6" fill="none" />
      <path d="M33 16C27 12 26 6 29 1c6 3 8 9 4 15z" fill="#5fe0b5" />
      <path d="M16 38h32l-4 24H20z" fill="#ffa14d" />
      <path d="M38 38h10l-4 24h-9z" fill="#e07f2c" />
      <path d="M14 36h36v7H14z" fill="#ffb978" />
      <Eye x={26} y={50} />
      <Eye x={37} y={50} />
      <path d="M28 55q4 3 7 0" stroke="#0f1d5c" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  kalle: (
    <>
      <path d="M26 54v8M36 54v8M22 62h8M32 62h8" stroke="#ffa14d" strokeWidth="3" strokeLinecap="round" />
      <path
        d="M14 36c0-9 6-12 9-15 0-11 6-17 14-17 9 0 14 6 14 14 0 7-3 10-3 17 0 12-8 20-18 20C20 55 14 47 14 36z"
        fill="#f4f6ff"
      />
      <path d="M4 40c9-9 20-11 31-7-2 12-12 18-22 16-4-1-7-4-9-9z" fill="#9fb0e8" />
      <path d="M4 40c6 1 11 1 17-1M9 46c5 0 9-1 14-3" stroke="#7385c9" strokeWidth="1.6" fill="none" />
      <path d="M49 16l13 4-13 5z" fill="#ffa14d" />
      <path d="M53 20l9 1-4 11-7-2z" fill="#fff" stroke="#9fb0e8" strokeWidth="1.2" />
      <path d="M54 24l4 .6M53 27l4 .6" stroke="#0f1d5c" strokeWidth="1.2" />
      <Eye x={42} y={14} r={3} />
    </>
  ),
  toni: (
    <>
      <path d="M52 2h9v61h-9z" fill="#b87444" />
      <path d="M58 2h3v61h-3z" fill="#8f5530" />
      <path
        d="M22 26c-9 8-12 21-9 36l8-9c12 3 20-4 21-16 0-9-9-16-20-11z"
        fill="#0f1d5c"
        stroke="#9fb0e8"
        strokeWidth="1.5"
      />
      <path d="M24 34c5-3 13-1 17 4-1 9-7 14-14 14-4-5-5-12-3-18z" fill="#f4f6ff" />
      <path d="M20 20c0-9 6-14 13-14 8 0 12 6 12 12 0 8-5 12-12 12-8 0-13-4-13-10z" fill="#f4f6ff" />
      <path d="M19 19C15 9 22 1 33 1c5 0 9 3 11 8-9-2-17 1-25 10z" fill="#ff5f6d" />
      <path d="M43 15l10 3-10 4z" fill="#ffcf33" />
      <Eye x={36} y={16} r={2.8} />
      <path d="M37 41l13-5M38 46l12 1" stroke="#ffcf33" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  uschi: (
    <>
      <path
        d="M4 58c0-4 4-6 10-6h30c5 0 6-4 6-12 0-6 3-9 7-9 5 0 6 5 6 10 0 12-5 20-17 20H8c-2 0-4-1-4-3z"
        fill="#ff9aa8"
      />
      <path d="M54 32l-3-11M60 32l2-11" stroke="#ff9aa8" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="51" cy="20" r="3.6" fill="#fff" />
      <circle cx="62" cy="20" r="3.6" fill="#fff" transform="translate(-1)" />
      <circle cx="51.6" cy="20.4" r="1.8" fill="#0f1d5c" />
      <circle cx="61.6" cy="20.4" r="1.8" fill="#0f1d5c" />
      <circle cx="26" cy="34" r="20" fill="#c3a5ff" />
      <path d="M12 48a20 20 0 0 0 34-14c0-3-1-6-2-9 0 14-14 26-32 23z" fill="#9b78e6" />
      <path
        d="M26 34c0-3 5-3 5 1 0 6-11 6-11-2 0-9 17-9 17 3 0 10-13 14-20 8"
        stroke="#0f1d5c"
        strokeWidth="2.4"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M56 43q2 2 5 0" stroke="#0f1d5c" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
  knut: (
    <>
      <path
        d="M8 14c8 4 40 4 48 0 4-2 6 1 4 5-4 9-4 25 0 35 2 4-1 7-5 5-9-4-37-4-46 0-4 2-7-1-5-5 4-10 4-26 0-35-2-4 0-7 4-5z"
        fill="#ffcf33"
      />
      <path d="M60 19c-4 9-4 25 0 35 2 4-1 7-5 5-9-4-37-4-46 0 22-6 42-4 51-40z" fill="#e5ac12" />
      <path d="M14 20h36M13 50h38" stroke="#0f1d5c" strokeOpacity=".25" strokeWidth="2" strokeDasharray="3 3" />
      <path d="M18 34q4 4 8 0M37 34q4 4 8 0" stroke="#0f1d5c" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <ellipse cx="32" cy="42" rx="3" ry="2.4" fill="#0f1d5c" />
    </>
  ),
  heidi: (
    <>
      <path d="M18 50l-4 11M31 50l-4 12M44 50l-4 11" stroke="#7fd0ff" strokeWidth="3.4" strokeLinecap="round" />
      <path
        d="M14 47C5 47 2 41 3 35c1-5 5-8 10-8C13 16 21 9 31 9c9 0 15 5 18 13 8 0 13 6 12 13-1 7-6 12-14 12z"
        fill="#f4f6ff"
      />
      <path d="M14 47C5 47 2 41 3 35c8 8 40 8 57 2-2 6-7 10-13 10z" fill="#9fb0e8" />
      <Eye x={25} y={28} r={3} />
      <Eye x={39} y={28} r={3} />
      <path d="M28 35q4 4 8 0" stroke="#0f1d5c" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="20" cy="34" r="2.6" fill="#ff9aa8" />
      <circle cx="44" cy="34" r="2.6" fill="#ff9aa8" />
    </>
  ),
  horst: (
    <>
      <path d="M22 4L44 30H12z" fill="#ff5f6d" />
      <path d="M22 4L44 30H32z" fill="#d93f4e" />
      <circle cx="21" cy="5" r="3.5" fill="#f4f6ff" />
      <path d="M14 28h29v9c0 7-6 10-14 10s-15-3-15-10z" fill="#ffd2b0" />
      <path d="M12 62c0-10 5-16 17-16s17 6 17 16z" fill="#45c79d" />
      <path d="M12 36c5 3 8-1 17-1s12 4 17 1c0 13-7 21-17 21S12 49 12 36z" fill="#f4f6ff" />
      <circle cx="29" cy="36" r="4" fill="#ff9aa8" />
      <Eye x={22} y={32} />
      <Eye x={36} y={32} />
      <path d="M46 62L56 12q5 2 5 12" stroke="#b87444" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M61 24v16" stroke="#f4f6ff" strokeWidth="1.2" />
      <path d="M56 42c3-4 7-4 8 0-1 4-5 4-8 0z" fill="#ffa14d" />
    </>
  ),
  rolf: (
    <>
      <path
        d="M44 44L58 14h5"
        stroke="#9fb0e8"
        strokeWidth="3.4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M4 50c0-12 6-18 18-18h16c8 0 11 6 11 18z" fill="#ff5f6d" />
      <path d="M4 50c0-4 1-7 2-9h42c1 3 1 6 1 9z" fill="#d93f4e" />
      <path d="M16 24h16v9H16z" fill="#0f1d5c" stroke="#9fb0e8" strokeWidth="1.4" />
      <path d="M19 20h10v5H19z" fill="#ffcf33" />
      <Eye x={15} y={39} r={3} />
      <Eye x={27} y={39} r={3} />
      <path d="M17 45q4 3 8 0" stroke="#0f1d5c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="14" cy="54" r="8" fill="#0f1d5c" stroke="#9fb0e8" strokeWidth="2" />
      <circle cx="14" cy="54" r="2.6" fill="#ffcf33" />
      <circle cx="41" cy="54" r="8" fill="#0f1d5c" stroke="#9fb0e8" strokeWidth="2" />
      <circle cx="41" cy="54" r="2.6" fill="#ffcf33" />
    </>
  ),
  erna: (
    <>
      <path d="M4 40c8 3 12 2 18-3 5-4 9-6 12-6l16-4c6 20-3 31-22 31C14 58 5 51 4 40z" fill="#ffcf33" />
      <path d="M18 42c8-4 16-3 22 1-3 8-16 11-22-1z" fill="#e5ac12" />
      <circle cx="42" cy="20" r="13" fill="#ffcf33" />
      <path d="M52 18c5-2 9-1 11 2-2 3-6 5-11 4z" fill="#ffa14d" />
      <path d="M36 8c1-4 4-6 7-6-1 2 0 4 2 5z" fill="#ffcf33" />
      <Eye x={45} y={17} r={2.8} />
      <path d="M2 58q5-4 10 0t10 0 10 0 10 0 10 0 10 0v5H2z" fill="#7fd0ff" />
    </>
  ),
  olga: (
    <>
      <path d="M12 26C12 12 20 4 32 4s20 8 20 22c0 7-2 11-4 15H16c-2-4-4-8-4-15z" fill="#c3a5ff" />
      <path d="M45 9c5 4 7 10 7 17 0 7-2 11-4 15H36c9-8 12-20 9-32z" fill="#9b78e6" />
      <path
        d="M18 39c-2 9-14 7-14 16M25 41c-1 9-9 10-9 20M32 41v20M39 41c1 9 9 10 9 20M46 39c2 9 14 7 14 16"
        stroke="#c3a5ff"
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="25" cy="24" r="5" fill="#fff" />
      <circle cx="39" cy="24" r="5" fill="#fff" />
      <circle cx="26" cy="25" r="2.6" fill="#0f1d5c" />
      <circle cx="38" cy="25" r="2.6" fill="#0f1d5c" />
      <path d="M28 33q4 4 8 0" stroke="#0f1d5c" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </>
  ),
  pingu: (
    <>
      <path d="M4 58V32c0-9 5-15 13-15s13 6 13 15v26z" fill="#0f1d5c" stroke="#9fb0e8" strokeWidth="1.4" />
      <path d="M9 58V38c0-5 3-8 8-8s8 3 8 8v20z" fill="#f4f6ff" />
      <path d="M14 27h6l-3 5z" fill="#ffa14d" />
      <circle cx="13" cy="24" r="1.9" fill="#fff" />
      <circle cx="21" cy="24" r="1.9" fill="#fff" />
      <path d="M34 58V24c0-9 5-15 13-15s13 6 13 15v34z" fill="#0f1d5c" stroke="#9fb0e8" strokeWidth="1.4" />
      <path d="M39 58V31c0-5 3-8 8-8s8 3 8 8v27z" fill="#f4f6ff" />
      <path d="M44 19h6l-3 5z" fill="#ffa14d" />
      <circle cx="43" cy="16" r="1.9" fill="#fff" />
      <circle cx="51" cy="16" r="1.9" fill="#fff" />
      <path d="M12 38l5 2 5-2v5l-5-2-5 2zM42 30l5 2 5-2v5l-5-2-5 2z" fill="#ff5f6d" />
      <path d="M6 59h9v4H6zM19 59h9v4h-9zM36 59h9v4h-9zM49 59h9v4h-9z" fill="#ffa14d" />
    </>
  ),
  bruno: (
    <>
      <circle cx="16" cy="15" r="8" fill="#b87444" />
      <circle cx="48" cy="15" r="8" fill="#8f5530" />
      <circle cx="16" cy="15" r="4" fill="#ff9aa8" />
      <circle cx="48" cy="15" r="4" fill="#ff9aa8" />
      <path d="M8 62c0-10 8-16 24-16s24 6 24 16z" fill="#8f5530" />
      <path d="M8 32c0-13 10-22 24-22s24 9 24 22-10 20-24 20S8 45 8 32z" fill="#b87444" />
      <path d="M46 15c6 4 10 10 10 17 0 13-10 20-24 20 14-6 20-20 14-37z" fill="#a0623a" />
      <ellipse cx="32" cy="39" rx="11" ry="8.5" fill="#ffd2b0" />
      <path d="M27 34h10l-5 6z" fill="#0f1d5c" />
      <path d="M32 40v3M28 44q4 3 8 0" stroke="#0f1d5c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M17 28q4 3 8 0" stroke="#0f1d5c" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <Eye x={43} y={28} r={3} />
      <path d="M14 54l10 5M40 59l10-5" stroke="#ffcf33" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
};

/** A fan (#395). The name always stands beside it as text. `hidden` shows only the outline of somebody still on the way. */
export function FanPicture({ id, hidden }: { id: FanId; hidden?: boolean }) {
  return (
    <svg className={hidden ? 'fan hidden-fan' : 'fan'} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {PICTURES[id]}
    </svg>
  );
}
