import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HUMOURS, setHumour, type Humour, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { humourOf } from '../humour.ts';
import { Segmented } from './ui/Segmented.tsx';

/** How much the app jokes, per person (#138); saved at once. */
export function HumourCard({ profiles }: { profiles: Profile[] }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query.
  const [chosen, setChosen] = useState<Record<string, Humour>>({});
  return (
    <section className="card" aria-labelledby="humour-title">
      <h3 id="humour-title">{t('humour.title')}</h3>
      <p className="muted small">{t('humour.hint')}</p>
      {profiles.map((p) => (
        <div key={p.id} className="stack">
          {profiles.length > 1 && <h4>{p.name}</h4>}
          <Segmented
            label={profiles.length > 1 ? `${t('humour.title')}: ${p.name}` : t('humour.title')}
            options={HUMOURS.map((value) => ({ value, text: t(`humour.${value}`) }))}
            value={chosen[p.id] ?? humourOf(p)}
            onChange={(h) => {
              setChosen({ ...chosen, [p.id]: h });
              void setHumour(db, p.id, h);
            }}
          />
        </div>
      ))}
    </section>
  );
}
