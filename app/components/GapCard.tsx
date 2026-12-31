import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { gapIdeas, type AimPart, type Lang, type PlannedSession, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { sportRecord } from '../crate.ts';
import { localeOf } from '../format.ts';
import { loadPlanInput } from '../planInput.ts';
import { reasonText } from '../reasonText.ts';
import { sessionName } from '../sessionName.ts';
import { RecordCover } from './ui/RecordCover.tsx';

/** The one thing the week still misses for the goal, with one suggestion at a time (#339). Only a tap plans it. */
export function GapCard({
  profile,
  weekStart,
  nowIso,
  part,
  name,
  onTake,
  unsure,
  onDone,
  onMissed,
}: {
  profile: Profile;
  weekStart: string;
  nowIso: string;
  part: AimPart;
  name: string;
  onTake: (s: PlannedSession) => void;
  /** A past session that would fill the gap and has no answer yet: the question comes before any suggestion. */
  unsure?: PlannedSession | undefined;
  onDone: (s: PlannedSession) => void;
  onMissed: (s: PlannedSession) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [turn, setTurn] = useState(0);
  const ideas = useLiveQuery(
    async () => gapIdeas(await loadPlanInput(weekStart, nowIso), { profileId: profile.id, now: nowIso, part }),
    [weekStart, nowIso, profile.id, part.id, part.activityTypeId],
  );
  const dayOf = (s: PlannedSession) =>
    new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long' }).format(new Date(s.start));
  if (unsure) {
    const label = { activity: sessionName(unsure, lang), day: dayOf(unsure) };
    return (
      <section className="gap-card" aria-labelledby="gap-title">
        <h3 id="gap-title">{t('gap.unsure', label)}</h3>
        <div className="actions">
          <button type="button" aria-label={t('gap.doneLabel', label)} onClick={() => onDone(unsure)}>
            {t('plan.done')}
          </button>
          <button
            type="button"
            className="ghost"
            aria-label={t('gap.missedLabel', label)}
            onClick={() => onMissed(unsure)}
          >
            {t('gap.missed')}
          </button>
        </div>
      </section>
    );
  }
  if (!ideas) return null;
  const idea = ideas[turn % Math.max(1, ideas.length)];
  const activity = idea && activityCatalogue.find((a) => a.id === idea.activityTypeId);
  const day = idea && dayOf(idea);
  return (
    <section className="gap-card" aria-labelledby="gap-title">
      <h3 id="gap-title">{t('gap.title', { name })}</h3>
      {idea && activity ? (
        <>
          <div className="gap-idea" aria-live="polite">
            <RecordCover record={sportRecord(activity)} />
            <p>
              <strong>{sessionName(idea, lang)}</strong>
              <span>{t('gap.when', { day, time: idea.start.slice(11, 16), count: idea.durationMin })}</span>
              <span className="small">{reasonText(idea.why, lang)}</span>
            </p>
          </div>
          <div className="actions">
            <button
              type="button"
              aria-label={t('plan.acceptLabel', { activity: sessionName(idea, lang), day })}
              onClick={() => {
                setTurn(0);
                onTake(idea);
              }}
            >
              {t('plan.accept')}
            </button>
            {ideas.length > 1 && (
              <button type="button" className="ghost" onClick={() => setTurn(turn + 1)}>
                {t('gap.other')}
              </button>
            )}
          </div>
        </>
      ) : (
        <p>{t('gap.none')}</p>
      )}
    </section>
  );
}
