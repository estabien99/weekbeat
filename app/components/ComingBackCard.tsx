import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FALLBACK_MIN,
  WORKOUT_TEMPLATES,
  addOwnSession,
  buildWorkout,
  intervalMinutes,
  intervalsOf,
  recentWorkouts,
  toIsoDate,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { AIM_HASH } from '../aim.ts';
import { comingBack, hardFits } from '../comingBack.ts';
import { db } from '../db.ts';
import { goalFocus } from '../goalFocus.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { localIso } from '../otherWeek.ts';
import { declineRestart, restartDeclined } from '../restart.ts';
import { sessionName } from '../sessionName.ts';
import { AskAlong } from './AskAlong.tsx';
import { SessionEditor } from './SessionEditor.tsx';

/** One exercise each for legs, back and pushing: enough for a first step. */
const SHORT = WORKOUT_TEMPLATES.find((w) => w.id === 'short-three')!;
/** For those who would rather start with a bang; its length comes with its sourced times. */
const HARD = WORKOUT_TEMPLATES.find((w) => w.id === 'short-hard')!;
const HARD_TIMES = intervalsOf(HARD, knowledgeRules);
/** Days that can be picked for a date with somebody. */
const DAYS_AHEAD = 7;

/**
 * Heute after a trip or a quiet week (#230): a first step instead of the rest day card (`children`): a short workout
 * right now, a hard one where it fits (`hardFits`), or a date with somebody. An offer only; it says nothing about what
 * was missed.
 */
export function ComingBackCard({
  profile,
  now,
  placeName,
  onSaved,
  children,
}: {
  profile: Profile;
  now: Date;
  placeName: (id?: string) => string | undefined;
  onSaved: (text: string) => void;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercises = useExercises(lang);
  const today = toIsoDate(now);
  const nowIso = localIso(now);
  const ahead = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) =>
    toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)),
  );
  const last = ahead.at(-1)!;
  const data = useLiveQuery(async () => {
    const [logs, sessions] = await Promise.all([
      db.loggedActivities.where('[profileId+start]').between([profile.id, ''], [profile.id, '\uffff']).toArray(),
      db.plannedSessions.where('[profileId+start]').between([profile.id, ''], [profile.id, '\uffff']).toArray(),
    ]);
    return { logs, sessions };
  }, [profile.id]);
  const [declined, setDeclined] = useState<string>();
  const [asking, setAsking] = useState(false);
  if (!data || !exercises) return null;

  const since = comingBack(profile, data.logs, today);
  if (!since || since === declined || restartDeclined(profile.id, since)) return children;

  const settle = (text: string) => {
    declineRestart(profile.id, since);
    setDeclined(since);
    onSaved(text);
  };
  const start = async (template: typeof SHORT, durationMin: number, ready: string) => {
    const recent = recentWorkouts(await db.plannedSessions.toArray(), profile.id);
    const { exerciseIds } = buildWorkout(template, exercises, knowledgeRules, recent, {
      level: profile.level,
      goal: goalFocus(profile),
    });
    await addOwnSession(db, profile.id, {
      activityTypeId: template.activityTypeId,
      start: nowIso,
      durationMin,
      workout: { templateId: template.id, exerciseIds },
    });
    settle(ready);
  };
  // Something to do together is planned already; a workout at home or a class is not what to ask a friend to.
  const hard =
    HARD_TIMES !== undefined &&
    buildWorkout(HARD, exercises, knowledgeRules).exerciseIds.length > 0 &&
    hardFits({ profile, ...data, catalogue: activityCatalogue, rules: knowledgeRules, today });
  const together = data.sessions
    .filter((s) => s.start.slice(0, 10) <= last)
    .filter((s) => s.status === 'accepted' && s.start > nowIso && !s.workout && !s.booking && !s.meet?.with)
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  if (asking)
    return (
      <section className="card" aria-label={t('back.friend')}>
        {together ? (
          <>
            <p>
              <strong>{sessionName(together, lang)}</strong>
            </p>
            <AskAlong
              key={together.id}
              s={together}
              profile={profile}
              place={placeName(together.placeId)}
              onDone={settle}
              onClose={() => (together.meet ? settle('') : setAsking(false))}
            />
          </>
        ) : (
          <SessionEditor
            profile={profile}
            days={ahead}
            day={ahead[1]!}
            defaultTime="18:00"
            own
            // The session is there now, so the question to the friend comes next.
            onDone={() => undefined}
            onCancel={() => setAsking(false)}
          />
        )}
      </section>
    );

  return (
    <section className="card" aria-labelledby="back-title">
      <h3 id="back-title">{t('back.title')}</h3>
      <p>{t('back.text')}</p>
      {hard && (
        <p id="back-hard" className="muted small">
          {t('back.hardHint')}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={() => void start(SHORT, FALLBACK_MIN, t('back.ready'))}>
          {t('back.short', { count: FALLBACK_MIN })}
        </button>
        {hard && (
          <button
            type="button"
            aria-describedby="back-hard"
            onClick={() => void start(HARD, intervalMinutes(HARD_TIMES), t('back.hardReady'))}
          >
            {t('back.hard', { count: intervalMinutes(HARD_TIMES) })}
          </button>
        )}
        <button type="button" className="ghost" onClick={() => setAsking(true)}>
          {t('back.friend')}
        </button>
        <button type="button" className="ghost" onClick={() => settle('')}>
          {t('back.no')}
        </button>
      </div>
      <p>
        <a href={AIM_HASH}>{t('back.goal')}</a>
      </p>
    </section>
  );
}
