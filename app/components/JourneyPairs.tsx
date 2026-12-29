import { useTranslation } from 'react-i18next';
import { pairHas, type Journey, type Lang, type Profile } from '../../core/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { nextPairs, pairBell, pairHalves, pairName, usePairs } from '../pairs.ts';
import { TRACK_HASH } from '../trackData.ts';
import { useDateText } from '../useDateText.ts';

/** What this skill opens together with an activity the person does (#230), and what is open already. */
export function JourneyPairs({ profile, today, journey }: { profile: Profile; today: string; journey: Journey }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const states = usePairs(profile, today)?.filter((s) => s.pair.journeyIds.includes(journey.id)) ?? [];
  const own = new Set([...profile.hobbies, ...profile.goals.flatMap((g) => g.activityTypeIds ?? [])]);
  const does = activityCatalogue.filter((a) => own.has(a.id));
  const open = states.filter((s) => s.openedOn);
  const next = nextPairs(
    states.filter((s) => s.weeks.done > 0 || does.some((a) => pairHas(s.pair, a))),
    profile,
  );
  if (open.length + next.length === 0) return null;
  const key = (met: boolean, text: string) => (
    <li>
      <span className={met ? 'fork-key met' : 'fork-key'} aria-hidden="true">
        {met ? '✓' : ''}
      </span>
      <span>
        <span className="sr-only">{t(met ? 'journey.fork.met' : 'journey.fork.open')}</span> {text}
      </span>
    </li>
  );
  return (
    <section className="subcard journey-finds" aria-labelledby="pairs-title">
      <h4 id="pairs-title">{t('pairs.title')}</h4>
      {open.length > 0 && (
        <>
          <ul className="fork-keys">
            {open.map((s) => (
              <li key={s.pair.id}>
                <span className="fork-key met" aria-hidden="true">
                  ✦
                </span>
                <span>
                  <strong>{pairName(t, s.pair.id)}</strong>
                  <br />
                  {pairBell(t, s.pair.id)}
                  <br />
                  <span className="muted small">{t('pairs.on', { date: dateText(s.openedOn!) })}</span>
                </span>
              </li>
            ))}
          </ul>
          <p>
            <a href={TRACK_HASH}>{t('journey.challenge.hear')}</a>
          </p>
        </>
      )}
      {next.length > 0 && <p>{t('pairs.how')}</p>}
      {next.map((s) => {
        const name = (journeys.find((j) => j.id === s.journeyId) ?? journey).name[lang];
        const halves = pairHalves(t, s, name);
        return (
          <div key={s.pair.id}>
            <p>
              <strong>{pairName(t, s.pair.id)}</strong>
            </p>
            <ul className="fork-keys">
              {key(s.skill.done >= s.skill.target, halves.skill)}
              {key(s.weeks.done >= s.weeks.target, halves.weeks)}
            </ul>
          </div>
        );
      })}
      {next.length > 0 && <p className="muted small">{t('pairs.calm')}</p>}
    </section>
  );
}
