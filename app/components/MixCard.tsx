import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveActivityMix, type Profile } from '../../core/index.ts';
import { db } from '../db.ts';
import { MixFields, type Mix } from './MixFields.tsx';

/** "Deine Mischung" under Ich: more or less of each activity, saved at once; the next proposal uses it (#134). */
export function MixCard({ profiles }: { profiles: Profile[] }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query (the fields are controlled).
  const [edited, setEdited] = useState<Record<string, Mix>>({});
  const people = profiles.filter((p) => p.hobbies.length > 0);
  if (people.length === 0) return null;
  return (
    <section className="card" aria-labelledby="mix-title">
      <h3 id="mix-title">{t('mix.title')}</h3>
      <p className="muted small">{t('mix.hint')}</p>
      {people.map((p) => (
        <div key={p.id} role="group" aria-label={p.name}>
          {people.length > 1 && <h4>{p.name}</h4>}
          <MixFields
            hobbies={p.hobbies}
            value={edited[p.id] ?? { activityMix: p.activityMix ?? [], ridesInDark: p.ridesInDark ?? false }}
            onChange={(m) => {
              setEdited({ ...edited, [p.id]: m });
              void saveActivityMix(db, p.id, m);
            }}
          />
        </div>
      ))}
    </section>
  );
}
