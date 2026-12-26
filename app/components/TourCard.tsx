import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { xpForLevel, type GameState, type Profile } from '../../core/index.ts';
import { joke } from '../humour.ts';
import { TOUR_STOPS, tourStop, type TourStop } from '../tour.ts';

/** What makes each stop recognisable; drawn by us, in the colours of the big session card (classes: styles.css). */
const SCENES: Record<TourStop, ReactNode> = {
  rehearsal: (
    <>
      <path className="t-line" d="M160 0V22" />
      <circle className="t-warm" cx="160" cy="30" r="9" />
      <rect className="t-shape" x="40" y="52" width="44" height="52" rx="4" />
      <circle className="t-cut" cx="62" cy="68" r="9" />
      <circle className="t-cut" cx="62" cy="90" r="9" />
      <rect className="t-shape" x="236" y="66" width="38" height="38" rx="4" />
      <circle className="t-cut" cx="255" cy="85" r="11" />
    </>
  ),
  garage: (
    <>
      <path className="t-shape" d="M78 104V48L160 14l82 34v56h-18V58H96v46z" />
      <path className="t-line" d="M98 64h124M98 72h124" />
    </>
  ),
  cellar: (
    <>
      <path className="t-shape" d="M50 104V60a110 50 0 0 1 220 0v44h-22V66a88 38 0 0 0-176 0v38z" />
      <path className="t-beam" d="M160 26l-34 78h68z" />
      <circle className="t-warm" cx="160" cy="28" r="6" />
    </>
  ),
  town: (
    <>
      <path
        className="t-shape"
        d="M20 104V60l20-18 20 18v44zM64 104V48l22-20 22 20v56zM212 104V48l22-20 22 20v56zM260 104V60l20-18 20 18v44z"
      />
      <path className="t-line" d="M20 18Q160 56 300 18" />
      <path className="t-warm" d="M64 28l14 3-9 12zM120 36l14 1-7 13zM186 37l14-1-7 14zM242 31l14-3-5 15z" />
    </>
  ),
  radio: (
    <>
      <path className="t-line" d="M160 30L136 104M160 30l24 74M148 68h24M142 86h36" />
      <circle className="t-warm" cx="160" cy="26" r="7" />
      <path
        className="t-line"
        d="M138 44a30 30 0 0 1 0-36M182 44a30 30 0 0 0 0-36M120 54a50 50 0 0 1 0-56M200 54a50 50 0 0 0 0-56"
      />
    </>
  ),
  lake: (
    <>
      <circle className="t-warm" cx="246" cy="32" r="15" />
      <path className="t-shape" d="M104 72a56 44 0 0 1 112 0z" />
      <path className="t-shape" d="M92 74h136v8H92z" />
      <path className="t-line" d="M20 90q14-8 28 0t28 0 28 0 28 0 28 0 28 0 28 0 28 0 28 0 28 0" />
    </>
  ),
  forest: (
    <>
      <path
        className="t-shape"
        d="M50 22l26 40H64l20 32H16l20-32H24zM104 40l19 30h-9l15 24H79l15-24h-9zM270 22l26 40h-12l20 32h-68l20-32h-12zM216 40l19 30h-9l15 24h-50l15-24h-9z"
      />
      <circle className="t-warm" cx="142" cy="30" r="4" />
      <circle className="t-warm" cx="160" cy="36" r="4" />
      <circle className="t-warm" cx="178" cy="30" r="4" />
    </>
  ),
  theatre: (
    <>
      <path className="t-shape" d="M60 36L160 6l100 30v8H60z" />
      <path className="t-shape" d="M70 48h14v56H70zM102 48h14v56h-14zM204 48h14v56h-14zM236 48h14v56h-14z" />
      <path className="t-warm" d="M122 48h76q-6 26-22 32 0-20-16-32-16 12-16 32-16-6-22-32z" />
    </>
  ),
  hall: (
    <>
      <path className="t-beam" d="M70 12L40 104h70zM160 12l-40 92h80zM250 12l-40 92h70z" />
      <path className="t-shape" d="M40 6h240v8H40z" />
      <circle className="t-warm" cx="70" cy="16" r="6" />
      <circle className="t-warm" cx="160" cy="16" r="6" />
      <circle className="t-warm" cx="250" cy="16" r="6" />
    </>
  ),
  stadium: (
    <>
      <path className="t-shape" d="M14 104V62q146-40 292 0v42h-24V76q-122-28-244 0v28z" />
      <path className="t-line" d="M44 56V20M276 56V20" />
      <path className="t-warm" d="M30 10h28v12H30zM262 10h28v12h-28z" />
    </>
  ),
  world: (
    <>
      <circle className="t-shape" cx="160" cy="54" r="42" />
      <path className="t-cutline" d="M118 54h84M160 12v84M160 12q-34 42 0 84M160 12q34 42 0 84" />
      <path className="t-line" d="M92 74Q160 16 236 34" />
      <path className="t-warm" d="M252 38l-20-13 3 10-6 9z" />
    </>
  ),
};

/** The audience grows from stop to stop; the rehearsal room has none yet. */
function Crowd({ index }: { index: number }) {
  const count = index * 3;
  return Array.from({ length: count }, (_, i) => (
    <circle key={i} className="t-crowd" cx={(320 / (count + 1)) * (i + 1)} cy={110 + (i % 2) * 3} r="6" />
  ));
}

function TourPicture({ stop, index }: { stop: TourStop; index: number }) {
  return (
    <svg className="tour-picture" viewBox="0 0 320 116" aria-hidden="true" focusable="false">
      {SCENES[stop]}
      <Crowd index={index} />
    </svg>
  );
}

/** The current level as a stop of the tour (#205): where you are, what comes next, and the stops played so far. */
export function TourCard({ profile, state }: { profile: Profile; state: GameState }) {
  const { t } = useTranslation();
  const now = tourStop(state.level);
  const nameOf = (level: number) => {
    const { stop, concert } = tourStop(level);
    const name = t(`tour.stops.${stop}`);
    return concert ? t('tour.concert', { name, n: concert }) : name;
  };
  const start = xpForLevel(state.level);
  const line = joke(t, profile, 'tour', now.index);
  return (
    <div className="tour">
      <TourPicture stop={now.stop} index={now.index} />
      <h4>{nameOf(state.level)}</h4>
      <p className="muted small">{t('tour.level', { level: state.level })}</p>
      {line && <p className="joke">{line}</p>}
      <progress
        aria-label={t('tour.progress', { next: nameOf(state.level + 1) })}
        value={state.xp - start}
        max={state.nextLevelXp - start}
      />
      <p>{t('tour.next', { next: nameOf(state.level + 1), left: state.nextLevelXp - state.xp })}</p>
      {now.index > 0 && (
        <details>
          <summary>{t('tour.plan')}</summary>
          <ol className="tour-plan">
            {TOUR_STOPS.slice(0, now.index).map((stop, index) => (
              <li key={stop}>
                <TourPicture stop={stop} index={index} />
                {t(`tour.stops.${stop}`)}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
