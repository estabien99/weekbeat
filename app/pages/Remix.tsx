import { useTranslation } from 'react-i18next';
import type { Profile } from '../../core/index.ts';
import { RemixChoices } from '../components/RemixChoices.tsx';
import { useRemix } from '../remixData.ts';
import { TRACK_HASH } from '../trackData.ts';

/** Where the sound should go for the next weeks (#138): look, listen, then choose, or not now. */
export function Remix({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const now = new Date();
  const state = useRemix(profile, now);
  if (!state) return null;
  return (
    <section aria-labelledby="remix-title" className="stack">
      <p>
        <a href={TRACK_HASH}>‹ {t('patterns.back')}</a>
      </p>
      <div className="page-head">
        <h2 id="remix-title">{t('remix.title')}</h2>
        <p className="muted">{t(state.due ? 'remix.intro' : 'remix.notNow')}</p>
      </div>
      {state.due && (
        <RemixChoices
          profile={profile}
          choices={state.choices}
          now={now}
          onDone={() => {
            location.hash = TRACK_HASH;
          }}
        />
      )}
    </section>
  );
}
