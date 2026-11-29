import type { ReactNode } from 'react';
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
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  meta?: string;
  chips?: string[];
  why?: string;
  children?: ReactNode;
}) {
  return (
    <article className="hero" aria-labelledby={`${id}-title`}>
      <div className="hero-head">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h3 className="hero-title" id={`${id}-title`}>
            {title}
          </h3>
          {meta && <span className="meta">{meta}</span>}
        </div>
        <svg className="hero-mark" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="26" fill="var(--hero-chip)" />
          <path
            d="M14 34h28M18 34l6-10 6 6 8-12"
            stroke="var(--warm)"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <Chips items={chips.map((text) => ({ text }))} />
      {why && <p className="why">{why}</p>}
      {children && <div className="actions">{children}</div>}
    </article>
  );
}
