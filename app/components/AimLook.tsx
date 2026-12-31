import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AIM_WENT, type Aim, type AimWent } from '../../core/index.ts';
import { BIG_GOAL_HASH } from '../bigGoal.ts';
import { meHash } from '../mePages.ts';

/** Where a goal gets easier or harder: its own form, the page with the way, or the weekly goal. */
const placeOf = (aim: Aim, hasDistance: boolean): 'form' | 'way' | 'week' =>
  aim.kind === 'day' && hasDistance ? 'way' : ['fitter', 'sport', 'week'].includes(aim.kind) ? 'week' : 'form';

/**
 * "Passt es noch?" (#372): once in four weeks, with an answer for each case. Nothing changes by the answer alone; easier
 * and harder say what could change and lead there.
 */
export function AimLook({
  aim,
  sessions,
  hasDistance,
  onLooked,
  onChange,
  onDone,
}: {
  aim: Aim;
  /** Sessions of the last four weeks. */
  sessions: number;
  hasDistance: boolean;
  onLooked: () => Promise<boolean>;
  onChange: () => void;
  /** All stays as it is. */
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [way, setWay] = useState<'easier' | 'harder'>();
  const place = placeOf(aim, hasDistance);
  if (way)
    return (
      <div className="subcard stack" role="status">
        <p>{t(`aim.look.${way}.${place === 'week' ? 'week' : aim.kind}`)}</p>
        <div className="actions">
          {place === 'form' ? (
            <button type="button" className="cta" onClick={onChange}>
              {t('aim.adjust')}
            </button>
          ) : (
            <a className="btn cta" href={place === 'way' ? BIG_GOAL_HASH : meHash('mix')}>
              {t(place === 'way' ? 'bigGoal.change' : 'aim.look.toWeek')}
            </a>
          )}
          <button type="button" className="ghost" onClick={onDone}>
            {t('aim.look.leave')}
          </button>
        </div>
      </div>
    );
  const turn = (to: 'easier' | 'harder') => void onLooked().then((ok) => ok && setWay(to));
  return (
    <div className="subcard stack">
      <p>
        <strong>{t('aim.ask.look')}</strong> {sessions > 0 && t('aim.look.lately', { count: sessions })}
      </p>
      <div className="actions">
        <button type="button" onClick={() => void onLooked().then((ok) => ok && onDone())}>
          {t('aim.look.fits')}
        </button>
        <button type="button" className="ghost" onClick={() => turn('easier')}>
          {t('aim.look.easierButton')}
        </button>
        <button type="button" className="ghost" onClick={() => turn('harder')}>
          {t('aim.look.harderButton')}
        </button>
      </div>
    </div>
  );
}

/** "Wie war es?" once the day is over (#372): one tap, and a kind word whatever the answer is. */
export function AimWentAsk({ aim, onSay }: { aim: Aim; onSay: (went: AimWent) => void }) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      {!aim.went && (
        <>
          <p>{t('aim.went.ask')}</p>
          <div className="actions">
            {AIM_WENT.map((w) => (
              <button key={w} type="button" className="ghost" onClick={() => onSay(w)}>
                {t(`aim.went.${w}.button`)}
              </button>
            ))}
          </div>
        </>
      )}
      {/* There from the start, so the answer is read out. */}
      <p role="status">{aim.went && t(`aim.went.${aim.went}.text`)}</p>
    </div>
  );
}
