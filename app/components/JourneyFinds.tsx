import { useTranslation } from 'react-i18next';
import { FINDS, MILESTONE_TUNING, type Journey, type JourneyMilestones, type Lang } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { exerciseHash } from '../exerciseLibrary.ts';
import { SONG_HASH } from '../journeySongs.ts';
import { useDateText } from '../useDateText.ts';

/** Hidden milestones of a journey (#177): what was found, what comes next, and that more is hidden after it. */
export function JourneyFinds({
  journey,
  milestones,
  onChoose,
}: {
  journey: Journey;
  milestones: JourneyMilestones;
  onChoose: (journeyId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const { found, next, total } = milestones;
  const { unit } = journey.finds;
  const exercise = exerciseLibrary.find((e) => e.id === journey.finds.exerciseId)!;
  const further = journeys.find((j) => j.id === journey.finds.journeyId)!;
  const text = {
    sound: t('journey.finds.sound'),
    exercise: t('journey.finds.exercise', { name: exercise.name[lang] }),
    journey: t('journey.finds.journey', { name: further.name[lang] }),
  };
  return (
    <section className="subcard journey-finds" aria-labelledby="finds-title">
      <h4 id="finds-title">{t('journey.finds.title')}</h4>
      {found.length > 0 && (
        <ul className="fork-keys">
          {found.map((f) => (
            <li key={f.find}>
              <span className="fork-key met" aria-hidden="true">
                ✦
              </span>
              <span>
                <strong>{text[f.find]}</strong>
                <br />
                <span className="muted small">
                  {t('journey.finds.on', { amount: t(`journey.finds.${unit}`, { count: f.at }), date: dateText(f.on) })}
                </span>
                <br />
                {f.find === 'sound' && <a href={SONG_HASH}>{t('journey.finds.hear')}</a>}
                {f.find === 'exercise' && <a href={exerciseHash(exercise.id)}>{t('journey.details')}</a>}
                {f.find === 'journey' && (
                  <button type="button" className="link" onClick={() => onChoose(further.id)}>
                    {t('journey.finds.look')}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {next && (
        <>
          <p id="finds-next">
            <span className="muted small">{t('journey.finds.next')}</span>
            <br />
            <strong>{text[next.find]}</strong>
          </p>
          <div className="quest-progress">
            <progress aria-labelledby="finds-next" value={total} max={next.at} />
            <span className="muted">{t('game.ofTarget', { done: total, target: next.at })}</span>
          </div>
          <p className="muted small">{t(`journey.finds.how.${unit}`, { max: MILESTONE_TUNING[unit].perDay })}</p>
          {found.length + 1 < FINDS.length && <p className="muted small">{t('journey.finds.hidden')}</p>}
        </>
      )}
    </section>
  );
}
