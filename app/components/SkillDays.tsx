import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isPaused, type Id, type Lang, type Profile } from '../../core/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { db } from '../db.ts';
import { loadJourneyData } from '../journeyData.ts';
import { putOnDays } from '../plugIn.ts';
import { whenDays } from '../whenDays.ts';
import { WhenDays } from './WhenDays.tsx';

/** Days in the week for the skill that is the goal (#347). The person taps them in; nothing lands there by itself. */
export function SkillDays({
  profile,
  journeyId,
  today,
  onSaved,
}: {
  profile: Profile;
  journeyId: Id;
  today: string;
  onSaved: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [chosen, setChosen] = useState<readonly string[]>();
  const data = useLiveQuery(
    async () => ({
      ...(await loadJourneyData(profile.id)),
      snacks: await db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
    }),
    [profile.id],
  );
  const journey = journeys.find((j) => j.id === journeyId);
  if (!data || !journey || isPaused(profile, today)) return null;
  if (data.runs.find((r) => r.journeyId === journeyId)?.resting) return null;
  const when = whenDays(journey, profile, today, data);
  if (!when) return null;
  const on = chosen ?? when.suggested;
  return (
    <div className="stack aim-days">
      <WhenDays
        profile={profile}
        days={when.days}
        has={when.has}
        on={on}
        onChange={setChosen}
        text={t('when.text', { name: when.exercise.name[lang] })}
        suggested={!chosen && on.length > 0}
      />
      {on.length > 0 && (
        <div className="actions">
          <button
            type="button"
            className="ghost"
            onClick={() =>
              void putOnDays(profile.id, { exerciseId: when.exercise.id, on: [...on].sort() }, journeyId).then(() => {
                setChosen(undefined);
                onSaved();
              })
            }
          >
            {t('aim.skill.put')}
          </button>
        </div>
      )}
    </div>
  );
}
