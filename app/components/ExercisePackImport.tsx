import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PackError,
  importExercisePack,
  parseExercisePack,
  type Exercise,
  type ExercisePack,
} from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { db } from '../db.ts';
import { licenceName } from '../exerciseLibrary.ts';

const libraryIds = new Set(exerciseLibrary.map((e) => e.id));
/** How many author names the preview lists before "and n more". */
const AUTHORS_SHOWN = 8;

type Status = { kind: 'ok' | 'error'; text: string; detail?: string } | null;

/** What the person confirms: name, size, licences, authors, and how many entries replace earlier ones. */
function summary(pack: ExercisePack, stored: Exercise[]) {
  const ids = new Set(stored.map((e) => e.id));
  const licences = new Set<string>();
  const authors = new Set<string>();
  for (const e of pack.exercises) {
    if (e.source.kind === 'own' || e.source.kind === 'weekbeat') continue;
    licences.add(licenceName(e.source.licence));
    for (const a of e.source.authors) authors.add(a);
  }
  return {
    count: pack.exercises.length,
    updated: pack.exercises.filter((e) => ids.has(e.id)).length,
    licences: [...licences],
    authors: [...authors],
  };
}

/**
 * Imports an exercise pack (a JSON file of openly licensed exercises) after a preview. The whole pack is checked
 * first; if any entry lacks licence or attribution, nothing is imported.
 */
export function ExercisePackImport() {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const confirmHeading = useRef<HTMLParagraphElement>(null);
  const [pending, setPending] = useState<{ pack: ExercisePack; info: ReturnType<typeof summary> } | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const isOpen = pending !== null;

  // Focus moves into the confirmation when it opens; when it closes it goes back to the file control.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) confirmHeading.current?.focus();
    else if (wasOpen.current) fileInput.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const pack = parseExercisePack(await f.text(), libraryIds);
      setPending({ pack, info: summary(pack, await db.customExercises.toArray()) });
      setStatus(null);
    } catch (e) {
      const reason = e instanceof PackError ? e.reason : 'not-json';
      setStatus({
        kind: 'error',
        text: t(`exercises.pack.errors.${reason}`),
        detail: e instanceof PackError && reason === 'bad-entry' ? e.message : undefined,
      });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const confirm = async () => {
    if (!pending) return;
    const count = await importExercisePack(db, pending.pack);
    setStatus({ kind: 'ok', text: t('exercises.pack.imported', { count, name: pending.pack.name }) });
    setPending(null);
  };

  const shownAuthors = pending ? pending.info.authors.slice(0, AUTHORS_SHOWN) : [];
  const moreAuthors = pending ? pending.info.authors.length - shownAuthors.length : 0;

  return (
    <div className="card stack">
      <h3>{t('exercises.pack.title')}</h3>
      <p className="muted">{t('exercises.pack.explain')}</p>
      <div className="actions">
        <label className="button ghost">
          {t('exercises.pack.choose')}
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
      </div>
      {pending && (
        <div
          className="subcard"
          role="alertdialog"
          aria-labelledby="pack-confirm"
          aria-describedby="pack-preview"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPending(null);
          }}
        >
          <p id="pack-confirm" ref={confirmHeading} tabIndex={-1}>
            <strong>{t('exercises.pack.confirmTitle', { name: pending.pack.name })}</strong>
          </p>
          <div id="pack-preview" className="stack">
            <p>
              {t('exercises.pack.count', { count: pending.info.count })}
              {pending.info.updated > 0 && ` ${t('exercises.pack.updated', { count: pending.info.updated })}`}
            </p>
            <p>{t('exercises.pack.licences', { list: pending.info.licences.join(', ') })}</p>
            <p className="pre-line">
              {t('exercises.pack.authors', { list: shownAuthors.join(', ') })}
              {moreAuthors > 0 && ` ${t('exercises.pack.moreAuthors', { count: moreAuthors })}`}
            </p>
          </div>
          <div className="actions">
            <button type="button" onClick={() => void confirm()}>
              {t('exercises.pack.confirm')}
            </button>
            <button type="button" className="ghost" onClick={() => setPending(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
      {status && (
        <div role={status.kind === 'error' ? 'alert' : 'status'}>
          <p className={status.kind === 'error' ? 'error' : 'ok'}>{status.text}</p>
          {status.detail && <p className="muted small pre-line">{status.detail}</p>}
        </div>
      )}
    </div>
  );
}
