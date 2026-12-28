import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setGameMode, type GameMode, type Id, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { choosePlain, isPlain } from '../plain.ts';

const MODES = ['solo', 'cooperative'] as const;

/** With the game or plain, per person (#230), and whether a household plays together (issue #7). Saves at once. */
export function GameSettings({ mode, profiles }: { mode: GameMode; profiles: Profile[] }) {
  const { t } = useTranslation();
  const id = useId();
  // Shown at once; the saved values follow through the live query (the controls are controlled).
  const [chosen, setChosen] = useState<Record<Id, boolean>>({});
  const [together, setTogether] = useState<GameMode | null>(null);
  const plain = (p: Profile) => chosen[p.id] ?? isPlain(p);
  const current = together ?? mode;
  return (
    <div className="card">
      <h3 id="game-settings">{t('settings.game.title')}</h3>
      {profiles.map((p) => (
        <fieldset key={p.id} className="choices">
          <legend>{profiles.length > 1 ? p.name : t('settings.game.how')}</legend>
          {(['play', 'plain'] as const).map((v) => (
            <label key={v} className="choice">
              <input
                type="radio"
                name={`${id}-${p.id}`}
                checked={plain(p) === (v === 'plain')}
                aria-describedby={`${id}-${p.id}-${v}`}
                onChange={() => {
                  setChosen({ ...chosen, [p.id]: v === 'plain' });
                  void choosePlain(p.id, v === 'plain', profiles, mode);
                }}
              />
              <span>
                <strong>{t(`settings.game.${v}.name`)}</strong>
                <span className="style-text" id={`${id}-${p.id}-${v}`}>
                  {t(`settings.game.${v}.text`)}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      {profiles.filter((p) => !plain(p)).length > 1 && (
        <fieldset className="choices">
          <legend>{t('settings.game.mode')}</legend>
          {MODES.map((m) => (
            <label key={m} className="choice">
              <input
                type="radio"
                name={`${id}-mode`}
                checked={current === m}
                onChange={() => {
                  setTogether(m);
                  void setGameMode(db, m);
                }}
              />
              <span>{t(`settings.game.modes.${m}`)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="muted small">{t('settings.game.hint')}</p>
    </div>
  );
}
