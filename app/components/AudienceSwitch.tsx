import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setAudience, type Profile } from '../../core/index.ts';
import { hasAudience } from '../audience.ts';
import { db } from '../db.ts';
import { humourOf } from '../humour.ts';
import { isPlain } from '../plain.ts';
import { Segmented } from './ui/Segmented.tsx';

/** The audience on or off, per person (#395); saved at once. */
export function AudienceSwitch({ profiles }: { profiles: Profile[] }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const label = t('fans.setting.title');
  return (
    <section className="card" aria-labelledby="audience-setting">
      <h3 id="audience-setting">{label}</h3>
      <p className="muted small">{t(profiles.every(isPlain) ? 'fans.setting.hintPlain' : 'fans.setting.hint')}</p>
      {profiles.map((p) => {
        const on = chosen[p.id] ?? hasAudience(p);
        return (
          <div key={p.id} className="stack">
            {profiles.length > 1 && <h4>{p.name}</h4>}
            <Segmented
              label={profiles.length > 1 ? `${label}: ${p.name}` : label}
              options={(['on', 'off'] as const).map((value) => ({ value, text: t(`fans.setting.${value}`) }))}
              value={on ? 'on' : 'off'}
              onChange={(v) => {
                setChosen({ ...chosen, [p.id]: v === 'on' });
                void setAudience(db, p.id, v === 'on');
              }}
            />
            {on && humourOf(p) === 'off' && <p className="muted small">{t('fans.setting.silent')}</p>}
          </div>
        );
      })}
    </section>
  );
}
