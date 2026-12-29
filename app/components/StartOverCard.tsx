import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { garminStateId } from '../garmin.ts';
import { who } from '../person.ts';
import { deleteEverything, deleteHistory, saveBackup } from '../startOver.ts';

type Which = 'history' | 'all';

/** Start over: one person's history or everything on this device, always after a question that names what goes. */
export function StartOverCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<Which | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const garmin = useLiveQuery(async () => Boolean(await db.connectors.get(garminStateId(profile.id))), [profile.id]);
  const question = useRef<HTMLParagraphElement>(null);
  const buttons = useRef<Partial<Record<Which, HTMLButtonElement | null>>>({});
  const last = useRef<Which | null>(null);
  // Focus goes to the question, and back to the button it came from.
  useEffect(() => {
    if (asking) question.current?.focus();
    else if (last.current) buttons.current[last.current]?.focus();
    last.current = asking;
  }, [asking]);

  const ask = (which: Which) => {
    setStatus(null);
    setAsking(which);
  };
  const backup = async () => {
    try {
      setStatus((await saveBackup()) === 'saved' ? { ok: true, text: t('data.exported') } : null);
    } catch {
      setStatus({ ok: false, text: t('data.exportFailed') });
    }
  };
  const remove = async (which: Which) => {
    setBusy(true);
    try {
      if (which === 'all') {
        await deleteEverything();
        return;
      }
      await deleteHistory(profile.id);
      setStatus({ ok: true, text: t('startOver.historyDone') });
    } catch {
      setStatus({ ok: false, text: t('startOver.failed') });
    }
    setBusy(false);
    setAsking(null);
  };

  return (
    <div className="card">
      <h3>{t('startOver.title')}</h3>
      <p className="muted">{t('startOver.explain')}</p>
      <div className="actions">
        {(['history', 'all'] as const).map((which) => (
          <button
            key={which}
            type="button"
            className="ghost"
            ref={(b) => {
              buttons.current[which] = b;
            }}
            onClick={() => ask(which)}
          >
            {t(`startOver.${which}`, who(profile))}
          </button>
        ))}
      </div>
      {asking && (
        <div
          className="subcard"
          role="alertdialog"
          aria-labelledby="start-over-q"
          aria-describedby="start-over-text"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !busy) setAsking(null);
          }}
        >
          <p id="start-over-q" ref={question} tabIndex={-1} key={asking}>
            <strong>{t(`startOver.${asking}Title`, who(profile))}</strong>
          </p>
          <div id="start-over-text" className="stack">
            {asking === 'all' ? (
              <p>{t('startOver.allText')}</p>
            ) : (
              <>
                <p>{t('startOver.historyGone')}</p>
                <p>{t('startOver.historyStays')}</p>
                {garmin && <p>{t('startOver.historyGarmin')}</p>}
              </>
            )}
            <p>{t('startOver.noUndo')}</p>
          </div>
          <div className="actions">
            <button type="button" className="ghost" disabled={busy} onClick={() => void backup()}>
              {t('startOver.backup')}
            </button>
            <button type="button" className="danger" disabled={busy} onClick={() => void remove(asking)}>
              {t(`startOver.${asking}Yes`)}
            </button>
            <button type="button" className="ghost" disabled={busy} onClick={() => setAsking(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className={status.ok ? 'ok' : 'error'} role={status.ok ? 'status' : 'alert'}>
          {status.text}
        </p>
      )}
    </div>
  );
}
