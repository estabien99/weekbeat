import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LOOK, LOOKS, setLook, type Look, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { applyLook } from '../look.ts';
import { Check } from './ui/Check.tsx';

/** How the app looks, per person; each colour is a small picture of itself, and a tap shows it at once. */
export function LookCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query.
  const [chosen, setChosen] = useState<Look>(profile.look ?? DEFAULT_LOOK);
  const choose = (look: Look) => {
    setChosen(look);
    applyLook(look);
    void setLook(db, profile.id, look);
  };
  return (
    <section className="card" aria-labelledby="look-title">
      <h3 id="look-title">{t('look.colours')}</h3>
      <div role="group" aria-labelledby="look-title" className="look-tiles">
        {LOOKS[chosen.theme].map((colour) => (
          <button
            key={colour}
            type="button"
            className="look-tile"
            aria-pressed={chosen.colour === colour}
            onClick={() => choose({ ...chosen, colour })}
          >
            <span className="look-pic" data-theme={chosen.theme} data-colour={colour} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="look-name">
              {t(`look.colour.${colour}`)}
              {chosen.colour === colour && <Check />}
            </span>
          </button>
        ))}
      </div>
      {chosen.colour !== 'contrast' && (
        <label className="choice">
          <input
            type="checkbox"
            checked={!chosen.fixed}
            onChange={(e) => {
              const { theme, colour } = chosen;
              choose({ theme, colour, ...(e.target.checked ? {} : { fixed: true as const }) });
            }}
          />
          <span>{t('look.follow')}</span>
        </label>
      )}
    </section>
  );
}
