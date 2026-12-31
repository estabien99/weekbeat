import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ActivityCategory } from '../../../core/index.ts';
import { useTheme } from '../../look.ts';
import { Cassette } from './Cassette.tsx';
import { Chips } from './Chips.tsx';
import { PosterArt } from './PosterArt.tsx';

/** The star on the poster with the minutes in it. */
const STAR = Array.from({ length: 32 }, (_, i) => {
  const r = i % 2 ? 47 : 58;
  return `${(60 + r * Math.cos((Math.PI * i) / 16)).toFixed(1)},${(60 + r * Math.sin((Math.PI * i) / 16)).toFixed(1)}`;
}).join(' ');

/**
 * Big session card: the session to do next. `eyebrow` is when ("Heute, 18:30"), `meta` where and how far,
 * `why` the planner's one-line reason; `children` holds the actions. Every look draws it its own way (display, poster,
 * cassette); the words and their order are the same.
 */
export function SessionCard({
  id,
  eyebrow,
  title,
  meta = [],
  chips = [],
  why,
  brings,
  minutes,
  kind,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  meta?: string[];
  chips?: string[];
  why?: string;
  /** What it brings (#341). */
  brings?: ReactNode;
  minutes: number;
  /** The kind of activity, for the picture on the poster. */
  kind?: ActivityCategory;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const time = t('today.minutes', { count: minutes });
  // Long names get smaller letters rather than a break inside a word.
  const longest = Math.max(...title.split(/\s+|(?<=-)/).map((w) => w.length), 4);
  return (
    <article className="hero session-hero" aria-labelledby={`${id}-title`}>
      <div className="hero-head">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h3 className="hero-title" id={`${id}-title`} style={{ '--longest': longest } as CSSProperties}>
            {title}
          </h3>
          <span className="meta">
            {theme === 'poster' ? (
              <>
                <span className="sr-only">{time} </span>
                {meta.join(' · ')}
              </>
            ) : (
              [time, ...meta].join(' · ')
            )}
          </span>
        </div>
        {theme === 'drum' && (
          <span
            className="hero-beats"
            aria-hidden="true"
            style={{ '--beats': Math.min(18, Math.max(1, Math.round(minutes / 5))) } as CSSProperties}
          />
        )}
        {theme === 'mixtape' && <Cassette />}
      </div>
      {theme === 'poster' && (
        <div className="poster-picture" aria-hidden="true">
          <PosterArt kind={kind ?? 'endurance'} />
          <span className="poster-star">
            <svg viewBox="0 0 120 120">
              <polygon points={STAR} />
            </svg>
            <span>{time}</span>
          </span>
        </div>
      )}
      <Chips items={chips.map((text) => ({ text }))} />
      {brings}
      {why && <p className="why">{why}</p>}
      {children && <div className="actions">{children}</div>}
    </article>
  );
}
