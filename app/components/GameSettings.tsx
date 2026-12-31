import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setGameMode, type GameMode, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { meHash } from '../mePages.ts';
import { modeOf } from '../mode.ts';
import { isPlain } from '../plain.ts';

const TOGETHER = ['solo', 'cooperative'] as const;

/** Where the game comes from, the mode (#358), and whether a household plays together (issue #7). Saves at once. */
export function GameSettings({ mode, profiles, active }: { mode: GameMode; profiles: Profile[]; active: Profile }) {
  const { t } = useTranslation();
  const id = useId();
  // Shown at once; the saved value follows through the live query (the controls are controlled).
  const [together, setTogether] = useState<GameMode | null>(null);
  const current = together ?? mode;
  return (
    <div className="card">
      <h3 id="game-settings">{t('settings.game.title')}</h3>
      <p>{t(isPlain(active) ? 'settings.game.off' : 'settings.game.on', { mode: t(`mode.${modeOf(active)}.name`) })}</p>
      <p>
        <a href={meHash('mix')}>{t('settings.game.toMode')}</a>
      </p>
      {profiles.filter((p) => !isPlain(p)).length > 1 && (
        <fieldset className="choices">
          <legend>{t('settings.game.mode')}</legend>
          {TOGETHER.map((m) => (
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
