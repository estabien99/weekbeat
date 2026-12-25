import { useTranslation } from 'react-i18next';
import { type Journey, type JourneyChallenges, type Lang, type Profile } from '../../core/index.ts';
import { knowledgeRules } from '../../knowledge/index.ts';
import { challengeOpen, challengeText } from '../challengeText.ts';
import { TRACK_HASH } from '../trackData.ts';
import { useDateText } from '../useDateText.ts';

/** Where the tips come from: sets may be spread over the day, and every set ends with something left. */
const RULES = ['minimal-dose-frequency-free', 'acsm-effort-reps-in-reserve'];

/**
 * The big challenge of a journey (#177). Shown only when the person is ready for one, never as a locked teaser, and
 * not on a rest day or while the plan rests; what was done stays.
 */
export function JourneyChallenge({
  profile,
  today,
  journey,
  challenges,
}: {
  profile: Profile;
  today: string;
  journey: Journey;
  challenges: JourneyChallenges;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const { done } = challenges;
  const open = challengeOpen(profile, today, challenges);
  if (!open && done.length === 0) return null;
  const { unit } = journey.finds;
  const direction = (id?: string) => {
    const name = journey.fork?.branches.find((b) => b.id === id)?.name[lang];
    return name && `${name}: `;
  };
  const sources = knowledgeRules.filter((r) => RULES.includes(r.id));
  return (
    <section className="subcard journey-finds" aria-labelledby="challenge-title">
      <h4 id="challenge-title">{t('journey.challenge.title')}</h4>
      {done.length > 0 && (
        <>
          <ul className="fork-keys">
            {done.map((d) => (
              <li key={`${d.branchId}:${d.target}`}>
                <span className="fork-key met" aria-hidden="true">
                  ★
                </span>
                <span>
                  <strong>
                    {direction(d.branchId)}
                    {challengeText(t, unit, d.target)}
                  </strong>
                  <br />
                  <span className="muted small">{t('journey.challenge.on', { date: dateText(d.on) })}</span>
                </span>
              </li>
            ))}
          </ul>
          <p>
            {t('journey.challenge.sound')} <a href={TRACK_HASH}>{t('journey.challenge.hear')}</a>
          </p>
        </>
      )}
      {open && (
        <>
          <p id="challenge-open">
            <strong>{challengeText(t, unit, open.target)}</strong>
          </p>
          <p>{t('journey.challenge.ready')}</p>
          <div className="quest-progress">
            <progress aria-labelledby="challenge-open" value={open.today} max={open.target} />
            <span className="muted">{t('journey.challenge.today', { done: open.today, target: open.target })}</span>
          </div>
          <p>{t(`journey.challenge.how.${unit}`)}</p>
          <p className="muted small">{t('journey.challenge.optional')}</p>
          {unit !== 'days' && (
            <details className="journey-choose">
              <summary>{t('journey.challenge.why')}</summary>
              <ul>
                {sources.map((r) => (
                  <li key={r.id}>
                    {r.summary[lang]} <a href={r.source.url}>{t('journey.challenge.source')}</a>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
