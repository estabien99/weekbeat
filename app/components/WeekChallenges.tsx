import { useTranslation } from 'react-i18next';
import type { Profile, WeekChallenge } from '../../core/index.ts';
import { useWeekChallenges } from '../useWeekChallenges.ts';

function Star({ on, fresh }: { on: boolean; fresh?: boolean }) {
  return (
    <svg
      className={['star', on ? 'on' : '', fresh ? 'fresh' : ''].filter(Boolean).join(' ')}
      width="28"
      height="28"
      viewBox="0 0 28 28"
      aria-hidden="true"
    >
      <path d="M14 3l3.4 7.2 7.8 1-5.7 5.5 1.4 7.8L14 20.7l-6.9 3.8 1.4-7.8-5.7-5.5 7.8-1z" />
    </svg>
  );
}

/** Three small challenges for the week (#320): what they ask, how far they are and where they already are in the plan. */
export function WeekChallenges({ profile, today }: { profile: Profile; today: string }) {
  const { t } = useTranslation();
  const now = useWeekChallenges(profile, today);
  if (!now) return null;
  const { week, stars, coming } = now;
  const all = week.challenges.every((c) => c.on);
  const says = (c: WeekChallenge) =>
    c.on
      ? t(c.on === today ? 'challenges.fresh' : 'challenges.done')
      : c.rests
        ? t('challenges.rests')
        : [
            ...(c.done > 0 ? [t('challenges.so', { done: c.done, target: c.target })] : []),
            t(coming.has(c.key) ? 'challenges.coming' : `challenges.how.${c.key}`),
          ].join(' · ');
  return (
    <section className="card week-challenges" aria-labelledby="week-challenges">
      <div className="challenges-head">
        <h3 id="week-challenges">{t('challenges.title')}</h3>
        {stars > 0 && <p className="stars-sum">{t('challenges.stars', { count: stars })}</p>}
      </div>
      <ul>
        {week.challenges.map((c) => (
          <li key={c.key} className={c.on ? 'met' : undefined}>
            <Star on={!!c.on} fresh={c.on === today} />
            <span>
              <strong>{t(`challenges.what.${c.key}`, { count: c.target })}</strong>
              <span className="small">{says(c)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">{t(all ? 'challenges.all' : 'challenges.free')}</p>
    </section>
  );
}

/** One line on "Heute" that leads to them. */
export function ChallengeLine({ profile, today }: { profile: Profile; today: string }) {
  const { t } = useTranslation();
  const now = useWeekChallenges(profile, today);
  if (!now) return null;
  const { challenges } = now.week;
  const done = challenges.filter((c) => c.on).length;
  return (
    <a className="challenge-line" href="#/pfad">
      <span className="stars-row">
        {challenges.map((c) => (
          <Star key={c.key} on={!!c.on} />
        ))}
      </span>
      <span>{t('challenges.line', { done, target: challenges.length })}</span>
    </a>
  );
}
