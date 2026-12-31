import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, PlannedSession } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { dayHash } from '../askHash.ts';
import type { Effect } from '../brings.ts';
import { sportRecord } from '../crate.ts';
import { sessionName } from '../sessionName.ts';
import { Brings } from './ui/Brings.tsx';
import { RecordCover } from './ui/RecordCover.tsx';

/** The next session on a day without one (#341): one line with its cover, a tap opens its day in the week. */
export function NextUp({
  session: s,
  when,
  effects,
  goal,
}: {
  session: PlannedSession;
  when: string;
  effects: readonly Effect[];
  goal: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const activity = activityCatalogue.find((a) => a.id === s.activityTypeId);
  return (
    <section className="card next-up" aria-labelledby={id}>
      {activity && <RecordCover record={sportRecord(activity)} />}
      <div>
        <p className="eyebrow">{when}</p>
        <h3 id={id}>
          <a href={dayHash(s.start.slice(0, 10))}>{sessionName(s, lang)}</a>
        </h3>
        <p>
          {t('today.minutes', { count: s.durationMin })} <Brings effects={effects} goal={goal} />
        </p>
      </div>
    </section>
  );
}
