import { useTranslation } from 'react-i18next';
import type { Lang, Profile } from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { recordText, type CrateInput, type CrateRecord } from '../crate.ts';
import { crateWhy } from '../crateWhy.ts';
import { whyText } from '../crateWhyText.ts';
import type { Guide } from '../guide.ts';
import { recordName } from '../families.ts';
import { effectsOf } from '../shelves.ts';
import { Brings } from './ui/Brings.tsx';
import { RecordCover } from './ui/RecordCover.tsx';

/** The one next step below the stage (#358): what for, up to three records to choose from, and a way past it. */
export function GuideCard({
  guide,
  input,
  quiet,
  onAsk,
  onSkip,
}: {
  guide: Guide;
  input: CrateInput & { profile: Profile };
  /** Nobody plays yet what the goal lacks. */
  quiet: boolean;
  onAsk: (record: CrateRecord) => void;
  onSkip: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const { kind, bar, records } = guide;
  const sport = bar?.activityTypeId && activityCatalogue.find((a) => a.id === bar.activityTypeId);
  // They said "not now" to what the goal lacks: that is fine, but not "done".
  const words = kind === 'stands' && bar ? 'later' : kind === 'gap' && quiet ? 'quiet' : kind;
  const lacks = bar && (sport ? recordName(sport)[lang] : t(`aim.part.${bar.id as 'strength'}`));
  return (
    <section className={`guide ${kind}`} aria-labelledby="guide-title">
      <p className="guide-eyebrow">{t(words === 'stands' ? 'guide.done' : 'guide.next')}</p>
      <h3 id="guide-title" tabIndex={-1}>
        {t(`guide.${words}.title`, { name: lacks })}
      </h3>
      <p>{t(`guide.${words}.text`, { name: lacks })}</p>
      {kind === 'stands' && records.length > 0 && <p className="guide-eyebrow">{t('guide.idea')}</p>}
      {records.length > 0 && (
        <ul className="guide-picks">
          {records.map((r, i) => {
            const why = whyText(crateWhy(r, input), t, lang);
            return (
              <li key={r.id}>
                <button type="button" onClick={() => onAsk(r)}>
                  <RecordCover record={r} />
                  <span>
                    {records.length > 1 && i === 0 && <span className="guide-tip">{t('guide.tip')}</span>}
                    <strong>{recordText(r, t, lang).title}</strong>
                    {/* What the goal lacks stands above already. */}
                    {why && kind !== 'gap' && kind !== 'stands' ? (
                      <span className="small">{why}</span>
                    ) : (
                      <Brings effects={effectsOf(r, input.profile)} goal={false} />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {words === 'stands' && (
        <div className="mixer-acts">
          <a className="main" href="#/woche">
            {t('stage.toWeek')}
          </a>
        </div>
      )}
      {kind !== 'stands' && (
        <div className="mixer-acts">
          {kind === 'week' && (
            <a className="main" href="#/woche">
              {t('guide.week.go')}
            </a>
          )}
          <button type="button" className="ghost" onClick={onSkip}>
            {t('guide.skip')}
          </button>
        </div>
      )}
    </section>
  );
}
