import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Exercise, Lang } from '../../core/index.ts';
import { ConfirmRemove } from '../components/ConfirmRemove.tsx';
import { db } from '../db.ts';
import { EXERCISES_HASH, LICENCE_URL, exerciseHash, licenceName, useExercises } from '../exerciseLibrary.ts';

const WGER = 'https://wger.de/';
const BY_SA_4 = 'https://creativecommons.org/licenses/by-sa/4.0/';

/** "Übungen: Quellen": where every library and pack text comes from, with authors, licence and link. */
export function ExerciseSources() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const exercises = useExercises(lang);
  const heading = useRef<HTMLHeadingElement>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const loaded = exercises !== undefined;
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);

  if (!exercises) return null;
  const library = exercises.filter((e) => e.source.kind === 'wger');
  const ours = exercises.filter((e) => e.source.kind === 'weekbeat');
  const packs = new Map<string, Exercise[]>();
  for (const e of exercises)
    if (e.source.kind === 'pack') packs.set(e.source.pack, [...(packs.get(e.source.pack) ?? []), e]);
  const newTab = <span className="sr-only"> {t('common.newTab')}</span>;

  return (
    <article aria-labelledby="sources-title" className="stack">
      <p>
        <a href={EXERCISES_HASH}>‹ {t('exercises.back')}</a>
      </p>
      <h2 id="sources-title" ref={heading} tabIndex={-1}>
        {t('exercises.sources.title')}
      </h2>
      <p role="status" className="ok">
        {status}
      </p>
      <div className="card stack">
        <p>{t('exercises.sources.intro')}</p>
        <p>{t('exercises.sources.licence')}</p>
        <ul className="link-list">
          <li>
            <a href={WGER} target="_blank" rel="noopener noreferrer">
              {t('exercises.sources.wger')}
              {newTab}
            </a>
          </li>
          <li>
            <a href={BY_SA_4} target="_blank" rel="noopener noreferrer">
              {t('exercises.sources.licenceLink')}
              {newTab}
            </a>
          </li>
        </ul>
      </div>
      <SourceList title={t('exercises.sources.library')} id="sources-library" exercises={library} lang={lang} />
      <SourceList title={t('exercises.sources.ours')} id="sources-ours" exercises={ours} lang={lang} />
      {[...packs].map(([pack, list], i) => (
        <SourceList
          key={pack}
          title={t('exercises.sources.pack', { pack })}
          id={`sources-pack-${i}`}
          exercises={list}
          lang={lang}
        >
          {confirming === pack ? (
            <ConfirmRemove
              text={t('exercises.pack.removeConfirm', { name: pack, count: list.length })}
              onYes={async () => {
                await db.customExercises.bulkDelete(list.map((e) => e.id));
                setConfirming(null);
                setStatus(t('exercises.pack.removed', { name: pack }));
                heading.current?.focus();
              }}
              onNo={() => setConfirming(null)}
            />
          ) : (
            <div className="actions">
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setStatus('');
                  setConfirming(pack);
                }}
              >
                {t('exercises.pack.remove', { name: pack })}
              </button>
            </div>
          )}
        </SourceList>
      ))}
    </article>
  );
}

function SourceList({
  title,
  id,
  exercises,
  lang,
  children,
}: {
  title: string;
  id: string;
  exercises: Exercise[];
  lang: Lang;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="card" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <ul className="source-list">
        {exercises.map((e) => {
          const s = e.source;
          if (s.kind === 'own') return null;
          if (s.kind === 'weekbeat') {
            return (
              <li key={e.id}>
                <a href={exerciseHash(e.id)}>
                  <strong>{e.name[lang]}</strong>
                </a>
                {s.basedOn.map((b) => (
                  <a key={b.url} href={b.url} target="_blank" rel="noopener noreferrer">
                    {b.title}
                    <span className="sr-only"> {t('common.newTab')}</span>
                  </a>
                ))}
              </li>
            );
          }
          return (
            <li key={e.id}>
              <a href={exerciseHash(e.id)}>
                <strong>{e.name[lang]}</strong>
              </a>
              <span>{t('exercises.authors', { list: s.authors.join(', ') })}</span>
              <span>
                <a href={LICENCE_URL[s.licence]} target="_blank" rel="noopener noreferrer">
                  {licenceName(s.licence)}
                  <span className="sr-only"> {t('common.newTab')}</span>
                </a>
                {' · '}
                {t(`exercises.changes.${s.changes}`)}
                {s.url && (
                  <>
                    {' · '}
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.kind === 'wger' ? t('exercises.sources.original') : t('exercises.source')}
                      <span className="sr-only"> {t('common.newTab')}</span>
                    </a>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
