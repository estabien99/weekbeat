import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { healthHold, isPaused, isSeated, placeFits, toIsoDate, type Lang, type Profile } from '../../core/index.ts';
import { aimNow, skillDays } from '../aimWeek.ts';
import { AIM_HASH, aimDue, aimTitle, aimWhen, leadingAim } from '../aim.ts';
import { type Effect, gapOf, unsureOf, weekBars } from '../brings.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { loadJourneyData, loadJourneyFocus } from '../journeyData.ts';
import { weekText } from '../paceText.ts';
import { shortName } from '../shortName.ts';
import { collectSo } from '../collect.ts';
import { meHash } from '../mePages.ts';
import { mondayIso } from '../trackData.ts';
import { useDateText } from '../useDateText.ts';
import { isPlain } from '../plain.ts';
import { AimBars } from './AimBars.tsx';
import { SetLine } from './SetLine.tsx';

/** The goal in front, on top of "Heute", "Woche" and "Entdecken" (#288): one line, one tap to change it. */
export function AimLine({
  profile,
  weekStart = mondayIso(new Date()),
  toWeek = false,
  onBar,
  only,
}: {
  profile: Profile;
  weekStart?: string;
  /** Leads to the suggestion for what is missing, which stands in "Woche". */
  toWeek?: boolean;
  onBar?: (id: string | undefined) => void;
  /** Just the bars, where the goal stands above them already. */
  only?: 'bars';
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const today = toIsoDate(new Date());
  const facts = useLiveQuery(
    async () => ({
      logs: await db.loggedActivities.where('profileId').equals(profile.id).toArray(),
      ...(await loadJourneyData(profile.id)),
      snacks: await db.plannedSnacks.where('profileId').equals(profile.id).toArray(),
      journeyId: (await loadJourneyFocus(profile.id, today))?.journeyId,
      places: await db.places.toArray(),
    }),
    [profile.id, today],
  );
  const aim = leadingAim(profile);
  const none = !aim || aim.kind === 'open';
  const due = aim && facts && aimDue(aim, profile, today, facts);
  const when = aim ? aimWhen(aim, t, today, date).join(' · ') : '';
  const resting = isPaused(profile, today);
  const journeyId = profile.aim?.journeyId ?? facts?.journeyId;
  const skill = journeyId && facts ? skillDays(journeyId, weekStart, today, facts) : undefined;
  const all = facts && !resting ? weekBars(profile, weekStart, today, { ...facts, skill }) : [];
  // The plain mode shows only what the goal asks for.
  const bars = isPlain(profile) ? all.filter((b) => b.target !== undefined) : all;
  const gap = gapOf(bars);
  const unsure = gap && facts && unsureOf(gap, facts.sessions, facts.logs, profile, weekStart, today);
  const sport = activityCatalogue.find((a) => a.id === aim?.activityTypeId);
  const homeless = !!sport && !!facts && ![undefined, ...facts.places].some((p) => placeFits(sport, p));
  const now = facts && !resting ? aimNow(profile, weekStart, today, facts) : undefined;
  const stands =
    now?.kind === 'number'
      ? [collectSo(t, lang, now.goal, now.done), weekText(t, lang, now)].filter(Boolean).join('. ')
      : now
        ? [
            ...(now.done > 0 ? [t('aim.skill.done', { count: now.done })] : []),
            ...(now.ahead > 0 ? [t('aim.skill.ahead', { count: now.ahead })] : []),
          ].join(' · ') || t(now.rests ? 'aim.skill.rests' : 'aim.skill.none')
        : '';
  // Only the person's own dates bring a sport Weekbeat never plans, so it says where those go (#347).
  const ownDates =
    gap?.id === 'sport' && activityCatalogue.find((a) => a.id === gap.activityTypeId)?.suggest === 'never';
  // The built-in strength workouts are not made for sitting. Better said than left out without a word (#347).
  const seatedOnly =
    aim?.kind === 'fitter' &&
    bars.some((b) => b.target !== undefined) &&
    !bars.some((b) => b.id === 'strength' && b.target !== undefined) &&
    profile.hobbies.some(isSeated);
  const daysFor = now?.kind === 'skill' && !now.rests && now.done + now.ahead === 0;
  const calm = !!unsure || !!healthHold(profile) || weekStart < mondayIso(new Date());
  const missing = gap?.activityTypeId
    ? activityCatalogue.find((a) => a.id === gap.activityTypeId)?.name[lang]
    : gap?.id;
  return (
    <div className="aim-box">
      {only !== 'bars' && (
        <>
          {' '}
          <div className="aim-line">
            <p>
              <span className="small muted">{t('aim.yours')}</span>
              <strong>{none ? t('aim.open') : aimTitle(aim, profile, t, lang)}</strong>
              {(due ?? when) && (
                <span className="small">
                  {due ? t(due === 'over' && !aim?.went ? 'aim.due.went' : `aim.due.${due}`) : when}
                </span>
              )}
            </p>
            <a
              className={due ? 'btn' : undefined}
              href={AIM_HASH}
              aria-label={t(none ? 'aim.chooseLabel' : 'aim.changeLabel')}
            >
              {t(none ? 'aim.choose' : 'aim.change')}
            </a>
          </div>
          {(!due || due === 'look') && stands && <p className="small aim-stands">{stands}</p>}
        </>
      )}
      {/* Nothing to play during a pause or while the self-check says no, and an old week keeps its own story. */}
      {aim &&
        facts &&
        only !== 'bars' &&
        (!due || due === 'look') &&
        !resting &&
        !healthHold(profile) &&
        weekStart >= mondayIso(new Date()) && <SetLine {...{ aim, profile, today, weekStart, facts }} offer={toWeek} />}
      <AimBars onOpen={onBar} bars={bars} homeless={homeless && bars.length > 0} calm={calm} />
      {ownDates && !calm && (
        <p className="small">
          {t('aim.ownDates')} <a href={meHash('times')}>{t('aim.toDates')}</a>
        </p>
      )}
      {seatedOnly && <p className="small">{t('aim.seated')}</p>}
      {daysFor && !due && !calm && (
        <p className="aim-idea">
          <a className="btn" href={AIM_HASH}>
            {t('aim.skill.days')}
          </a>
        </p>
      )}
      {toWeek && gap && missing && !calm && !homeless && !ownDates && (
        <p className="aim-idea">
          <a className="btn" href="#/woche">
            {t('gap.idea', { name: gap.activityTypeId ? shortName(missing) : t(`aim.part.${gap.id as Effect}`) })}
          </a>
        </p>
      )}
    </div>
  );
}
