import { useTranslation } from 'react-i18next';
import { answerPattern, isoWeek, type Lang, type Pattern, type Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { weekdayNames } from '../format.ts';
import { joke } from '../humour.ts';
import { slotName } from '../patternText.ts';
import { Joke } from './ui/Joke.tsx';

/** One pattern in plain words (#138) with the one change to make and "not true"; `onAnswer` gets what to say then. */
export function PatternCard({
  profile,
  pattern: p,
  now,
  onAnswer,
}: {
  profile: Profile;
  pattern: Pattern;
  now: Date;
  onAnswer: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const slot = p.kind === 'slot-good' || p.kind === 'slot-bad' ? p : undefined;
  const values = {
    slot: slot ? slotName(t, lang, slot.day, slot.part) : '',
    day: slot ? weekdayNames(lang)[slot.day] : '',
    min: p.kind === 'length' ? p.maxMin : 0,
    activity:
      p.kind === 'activity'
        ? (activityCatalogue.find((a) => a.id === p.activityTypeId)?.name[lang] ?? p.activityTypeId)
        : '',
    hit: p.tally.hit,
    of: p.tally.of,
    otherHit: p.other.hit,
    otherOf: p.other.of,
  };
  const title = t(`patterns.${p.kind}.title`, values);
  const use = async () => {
    await answerPattern(db, profile.id, p.id, 'use', {
      sessionMin: p.kind === 'length' ? p.maxMin : undefined,
      moreOf: p.kind === 'activity' ? p.activityTypeId : undefined,
    });
    onAnswer(t(`patterns.${p.kind}.used`, values));
  };
  const reject = async () => {
    await answerPattern(db, profile.id, p.id, 'no');
    onAnswer(t('patterns.rejected'));
  };
  return (
    <article className="card" aria-labelledby={`p-${p.id}`}>
      <h3 id={`p-${p.id}`}>{title}</h3>
      <p>{t(`patterns.${p.kind}.text`, values)}</p>
      <Joke text={joke(t, profile, p.kind, isoWeek(now).week, values)} />
      <div className="actions">
        <button type="button" onClick={() => void use()}>
          {t(`patterns.${p.kind}.action`, values)}
        </button>
        <button
          type="button"
          className="ghost"
          aria-label={t('patterns.notTrueLabel', { title })}
          onClick={() => void reject()}
        >
          {t('patterns.notTrue')}
        </button>
      </div>
    </article>
  );
}
