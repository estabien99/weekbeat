import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  firstTimes,
  lastWeeks,
  thenAndNow,
  toIsoDate,
  type IsoDate,
  type Lang,
  type Profile,
  type TestResult,
  type ThenAndNow,
  type WeekUnit,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { WeekRows } from '../components/WeekRows.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { db } from '../db.ts';
import { useExercises } from '../exerciseLibrary.ts';
import { ME_HASH } from '../mePages.ts';
import { useDateText } from '../useDateText.ts';

/**
 * "Deine Wochen" (#230): the last weeks as bars, the own tests then and now, and sports that joined. Facts only, the
 * same with and without the game; the planner reads none of it.
 */
export function Weeks({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const exercises = useExercises(lang);
  const [picked, setPicked] = useState<WeekUnit>();
  const data = useLiveQuery(async () => {
    const [logs, planned, sets, blocks, people] = await Promise.all([
      db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      db.plannedSessions.where('profileId').equals(profile.id).toArray(),
      db.practiceSets.where('profileId').equals(profile.id).toArray(),
      db.practiceBlocks.where('profileId').equals(profile.id).toArray(),
      db.profiles.where('householdId').equals(profile.householdId).toArray(),
    ]);
    return { logs, planned, sets, blocks, people };
  }, [profile.id, profile.householdId]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!data || !exercises) return null;

  const today = toIsoDate(new Date());
  const weeks = lastWeeks({
    profile,
    logs: data.logs,
    planned: data.planned,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today,
  });
  const tests = thenAndNow(profile.id, data.sets, data.blocks, today);
  const joined = firstTimes(profile.id, data.logs, weeks.at(-1)!.weekStart, today);

  // Kilometres only for those who have some; it opens on what the person's own goal counts.
  const units: WeekUnit[] = ['sessions', 'minutes', ...(weeks.some((w) => w.amounts.km > 0) ? ['km' as const] : [])];
  const kind = profile.goals[0]?.kind;
  const own: WeekUnit = kind === 'minutes' ? 'minutes' : kind === 'distance' ? 'km' : 'sessions';
  const unit = [picked, own].find((u) => u !== undefined && units.includes(u)) ?? 'sessions';

  const result = (key: 'first' | 'latest', x: ThenAndNow, r: TestResult) =>
    t(`weeks.tests.${key}`, { what: t(`weeks.tests.${x.unit}`, { count: r.value }), date: date(r.on) });
  const activity = (id: string) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id;
  const row = (key: string, name: string, lines: string[]) => (
    <li key={key}>
      <strong>{name}</strong>
      {lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </li>
  );
  const since = (on: IsoDate) => t('weeks.joined.on', { date: date(on) });

  return (
    <section className="stack" aria-labelledby="weeks-title">
      <p>
        <a href={ME_HASH}>‹ {t('nav.me')}</a>
      </p>
      <div className="page-head">
        <h2 id="weeks-title">{t('weeks.title')}</h2>
        <p className="muted">{t('weeks.intro')}</p>
      </div>
      <section className="card" aria-labelledby="weeks-rows">
        <h3 id="weeks-rows">{t('weeks.last', { count: weeks.length })}</h3>
        <Segmented
          label={t('weeks.unit')}
          options={units.map((value) => ({ value, text: t(`weeks.units.${value}`) }))}
          value={unit}
          onChange={setPicked}
        />
        <WeekRows weeks={weeks} unit={unit} people={data.people} />
        <p className="muted small">{t('weeks.hint')}</p>
      </section>
      {tests.length > 0 && (
        <section className="card" aria-labelledby="weeks-tests">
          <h3 id="weeks-tests">{t('weeks.tests.title')}</h3>
          <ul className="history-facts">
            {tests.map((x) =>
              row(
                `${x.exerciseId}-${x.unit}`,
                exercises.find((e) => e.id === x.exerciseId)?.name[lang] ?? x.exerciseId,
                [...(x.first ? [result('first', x, x.first)] : []), result('latest', x, x.latest)],
              ),
            )}
          </ul>
        </section>
      )}
      {joined.length > 0 && (
        <section className="card" aria-labelledby="weeks-joined">
          <h3 id="weeks-joined">{t('weeks.joined.title')}</h3>
          <ul className="history-facts">
            {joined.map((x) => row(x.activityTypeId, activity(x.activityTypeId), [since(x.on)]))}
          </ul>
        </section>
      )}
    </section>
  );
}
