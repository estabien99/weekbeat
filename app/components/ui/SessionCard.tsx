import type { CSSProperties, ReactNode } from 'react';
import { Chips } from './Chips.tsx';

/**
 * Big session card: the session to do next. `eyebrow` is when ("Heute, 18:30"), `meta` how long and where,
 * `why` the planner's one-line reason; `children` holds the actions.
 */
export function SessionCard({
  id,
  eyebrow,
  title,
  meta,
  chips = [],
  why,
  minutes,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  meta?: string;
  chips?: string[];
  why?: string;
  /** How long it takes, drawn as beats. */
  minutes?: number;
  children?: ReactNode;
}) {
  const beats = Math.min(18, Math.max(1, Math.round((minutes ?? 0) / 5)));
  return (
    <article className="hero session-hero" aria-labelledby={`${id}-title`}>
      <div className="hero-head">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h3 className="hero-title" id={`${id}-title`}>
            {title}
          </h3>
          {meta && <span className="meta">{meta}</span>}
        </div>
        {minutes !== undefined && (
          <span className="hero-beats" aria-hidden="true" style={{ '--beats': beats } as CSSProperties} />
        )}
      </div>
      <Chips items={chips.map((text) => ({ text }))} />
      {why && <p className="why">{why}</p>}
      {children && <div className="actions">{children}</div>}
    </article>
  );
}
