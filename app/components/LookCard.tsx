import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LOOK, isLook, LOOKS, setLook, THEMES, type Look, type Profile, type Theme } from '../../core/index.ts';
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
  /** Dark and high contrast are in every theme and stay; the others start with the theme's first colour. */
  const inTheme = (theme: Theme): Look => ({
    ...chosen,
    theme,
    colour: isLook({ theme, colour: chosen.colour }) ? chosen.colour : LOOKS[theme][0],
  });
  const tile = (look: Look, on: boolean, name: string) => (
    <button type="button" className="look-tile" aria-pressed={on} onClick={() => choose(look)}>
      <span className="look-pic" data-theme={look.theme} data-colour={look.colour} aria-hidden="true">
        <b>Beat</b>
        <i />
        <i />
        <i />
      </span>
      <span className="look-name">
        {name}
        {on && <Check />}
      </span>
    </button>
  );
  return (
    <section className="card" aria-labelledby="theme-title">
      <h3 id="theme-title">{t('look.themes')}</h3>
      <div role="group" aria-labelledby="theme-title" className="look-tiles">
        {THEMES.map((theme) => (
          <Fragment key={theme}>{tile(inTheme(theme), chosen.theme === theme, t(`look.theme.${theme}`))}</Fragment>
        ))}
      </div>
      <h3 id="look-title">{t('look.colours')}</h3>
      <div role="group" aria-labelledby="look-title" className="look-tiles">
        {LOOKS[chosen.theme].map((colour) => (
          <Fragment key={colour}>
            {tile({ ...chosen, colour }, chosen.colour === colour, t(`look.colour.${colour}`))}
          </Fragment>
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
