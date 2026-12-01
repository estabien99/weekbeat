import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PATHS,
  ValidationError,
  enrollPath,
  pathById,
  suggestPaths,
  type Lang,
  type PathSuggestion,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue, knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { usePathHistory, type PracticeData } from '../practiceData.ts';

/**
 * "Passt zu dir" (#107 F): paths that fit what the person does, each with a one-line why from its rule. A
 * suggestion is an offer: the person subscribes, nothing starts by itself. Hidden when nothing fits.
 */
export function PathSuggestions({ profile, data, today }: { profile: Profile; data: PracticeData; today: string }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const history = usePathHistory(profile);
  const [error, setError] = useState('');
  if (!history) return null;
  const suggestions = suggestPaths({
    profile,
    paths: PATHS,
    logs: history.logs,
    planned: history.planned,
    catalogue: activityCatalogue,
    rules: knowledgeRules,
    today,
    walkedPathIds: data.walkedPathIds,
  });
  if (suggestions.length === 0) return null;

  const name = (id: string) => activityCatalogue.find((a) => a.id === id)?.name[lang] ?? id;
  const why = ({ reason }: PathSuggestion) => {
    if (reason.kind === 'complement') {
      return t('path.suggest.complement', { activities: reason.activityIds.map(name).join(', ') });
    }
    return t(`path.suggest.gap.${reason.need}`, { average: reason.average, target: reason.target });
  };
  // The same rule backs several suggestions (the WHO target): its text is shown once, under the first.
  const shown = new Set<string>();
  const source = ({ reason }: PathSuggestion) => {
    if (shown.has(reason.ruleId)) return undefined;
    shown.add(reason.ruleId);
    return knowledgeRules.find((r) => r.id === reason.ruleId)?.summary[lang];
  };
  const subscribe = async (pathId: string) => {
    setError('');
    try {
      await enrollPath(db, profile.id, pathId, today);
    } catch (e) {
      setError(e instanceof ValidationError ? t(`errors.${e.field}`, { defaultValue: e.message }) : String(e));
    }
  };

  return (
    <section className="card" aria-labelledby="suggest-title">
      <h3 id="suggest-title">{t('path.suggest.title')}</h3>
      <p className="muted">{t('path.suggest.intro')}</p>
      <ul className="suggestions">
        {suggestions.map((s) => {
          const path = pathById(s.pathId)!;
          const src = source(s);
          const walking = (path.kind === 'micro' ? data.microEnrollment : data.enrollment)?.pathId;
          return (
            <li key={s.pathId} className="subcard">
              <h4>{path.name[lang]}</h4>
              <p>{why(s)}</p>
              {src && <p className="muted small">{src}</p>}
              <div className="actions">
                <button type="button" className="ghost" onClick={() => void subscribe(s.pathId)}>
                  {walking ? t('path.switchTo', { name: path.name[lang] }) : t('path.walk', { name: path.name[lang] })}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p role="alert" className="error">
        {error}
      </p>
    </section>
  );
}
