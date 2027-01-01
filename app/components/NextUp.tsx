import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { Lang, PlannedSession } from '../../core/index.ts';
import { dayHash } from '../askHash.ts';
import type { Effect } from '../brings.ts';
import type { CrateRecord } from '../crate.ts';
import { sessionName } from '../sessionName.ts';
import { Brings } from './ui/Brings.tsx';
import { RecordCover } from './ui/RecordCover.tsx';

/** The next session on a day without one (#341): one line with its cover, a tap opens its day in the week. */
export function NextUp({
  session: s,
  when,
  effects,
  goal,
  line,
  cover,
  routine,
}: {
  session: PlannedSession;
  when: string;
  effects: readonly Effect[];
  goal: boolean;
  /** What it is for, in one line. */
  line?: { text: string; goal: boolean } | undefined;
  cover?: CrateRecord | undefined;
  /** The routine it belongs to. */
  routine?: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  return (
    <section className="card next-up" aria-labelledby={id}>
      {cover && <RecordCover record={cover} />}
      <div>
        <p className="eyebrow">{when}</p>
        <h3 id={id}>
          <a href={dayHash(s.start.slice(0, 10))}>{sessionName(s, lang)}</a>
        </h3>
        <p>
          {t('today.minutes', { count: s.durationMin })} <Brings effects={effects} goal={goal} line={line} />
        </p>
        {routine && <p className="small">{t('routine.of', { name: routine })}</p>}
      </div>
    </section>
  );
}
