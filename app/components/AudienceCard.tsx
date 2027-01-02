import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { OCCASION_FANS, WEEKLY_FANS, type FanId, type IsoDate, type Profile } from '../../core/index.ts';
import { audienceOf, hasAudience } from '../audience.ts';
import { loadBadgeData } from '../badges.ts';
import { AUDIENCE_HASH, meHash } from '../mePages.ts';
import { FanPicture } from './ui/FanPicture.tsx';

/** English kinds are small inside a sentence, here they begin one. */
const start = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** Everybody who came so far (#395), and who is still on the way: the next regular and what the others wait for. */
export function AudienceCard({ profile, today }: { profile: Profile; today: IsoDate }) {
  const { t } = useTranslation();
  const data = useLiveQuery(() => loadBadgeData(profile), [profile.householdId, profile.id]);
  const title = useRef<HTMLHeadingElement>(null);
  const ready = !!data;
  // Opened from "Heute": go to the audience, not to the top of the page.
  useEffect(() => {
    if (ready && location.hash === AUDIENCE_HASH) title.current?.focus();
  }, [ready]);
  if (!data || !hasAudience(profile)) return null;
  const fans = audienceOf(profile, data, today);
  const here = new Set<FanId>(fans.map((f) => f.id));
  const next = WEEKLY_FANS.find((id) => !here.has(id));
  const waiting = [
    ...(next ? [{ id: next as FanId, hint: 'next' }] : []),
    ...OCCASION_FANS.filter((id) => !here.has(id)).map((id) => ({ id: id as FanId, hint: id as string })),
  ];
  return (
    <section className="card" aria-labelledby="audience-title">
      <h3 id="audience-title" ref={title} tabIndex={-1}>
        {t('fans.title')}
      </h3>
      <p className="muted">{t('fans.text')}</p>
      <p>
        <strong>{t('fans.count', { count: fans.length })}</strong>
      </p>
      <ul className="fans">
        {fans.map(({ id }) => (
          <li key={id}>
            <FanPicture id={id} />
            <strong>{t(`fans.who.${id}.name`)}</strong>
            <span>
              {start(t(`fans.who.${id}.kind`))}. {t(`fans.who.${id}.about`)}
            </span>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <>
          <h4>{t('fans.waiting')}</h4>
          <ul className="fans waiting">
            {waiting.map(({ id, hint }) => (
              <li key={id}>
                <FanPicture id={id} hidden />
                <span>{t(`fans.hints.${hint}`)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <a className="small" href={meHash('game')}>
        {t('fans.off')}
      </a>
    </section>
  );
}
