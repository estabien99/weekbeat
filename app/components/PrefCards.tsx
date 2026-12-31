import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteProgramme,
  getAvailability,
  savePreferences,
  saveProgramme,
  setFixedDates,
  setWindows,
  toIsoDate,
  updateProfile,
  type Level,
  type Preferences,
  type Profile,
} from '../../core/index.ts';
import { COACH_ID, coachProgramme } from '../../connectors/freeletics-coach/coach.ts';
import { coachDraftError, coachDraftOf, type CoachDraft } from '../coach.ts';
import { db } from '../db.ts';
import { editable, who } from '../person.ts';
import { AvailabilityEditor } from './AvailabilityEditor.tsx';
import { CoachFields } from './CoachFields.tsx';
import { FixedDates } from './FixedDates.tsx';
import { HobbyFields } from './HobbyFields.tsx';
import { MixCard } from './MixCard.tsx';

/** What the person likes, how long and how the week comes about: one page each under the settings. */

const prefsOf = (p: Profile): Preferences => ({
  hobbies: p.hobbies,
  sessionMin: p.preferredSessionMin,
  autoPlan: p.autoPlan ?? false,
});

/** "Sportarten": the whole list, then more or less of what is picked; saved at once. */
export function SportsCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const id = useId();
  // Shown at once; the saved value follows through the live query.
  const [hobbies, setHobbies] = useState(profile.hobbies);
  return (
    <>
      <section className="card" aria-labelledby={`${id}-title`}>
        <h3 id={`${id}-title`}>{t('interview.hobbies.title', who(profile))}</h3>
        <p className="muted small" id={`${id}-hint`}>
          {t('interview.hobbies.hint')}
        </p>
        <HobbyFields
          value={hobbies}
          describedBy={`${id}-hint`}
          onChange={(h) => {
            setHobbies(h);
            void savePreferences(db, profile.id, { ...prefsOf(profile), hobbies: h });
          }}
        />
        <p className="small muted">{t('interview.hobbies.own')}</p>
      </section>
      <MixCard profiles={[profile]} />
    </>
  );
}

/** "Zeiten und feste Termine"; saved at once. */
export function TimesCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const availability = useLiveQuery(() => getAvailability(db, profile.id), [profile.id]);
  if (availability === undefined) return null;
  return (
    <>
      <section className="card" aria-labelledby="times-title">
        <h3 id="times-title">{t('settings.editTimes', who(profile))}</h3>
        <AvailabilityEditor
          initial={availability.windows}
          withBreaks
          onChange={(w) => void setWindows(db, profile.id, w)}
        />
      </section>
      <section className="card" aria-labelledby="fixed-title">
        <h3 id="fixed-title">{t('fixed.title')}</h3>
        <p className="muted small">{t('fixed.hint')}</p>
        <FixedDates
          names
          value={profile.fixedDates ?? []}
          likes={profile.hobbies}
          onChange={(dates) => void setFixedDates(db, profile.id, dates)}
        />
      </section>
      <p className="muted small">{t('fixed.savedAtOnce')}</p>
    </>
  );
}

const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];

/** "Erfahrung und Dauer", and whether Weekbeat proposes the week by itself; saved at once. */
export function SessionsCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const id = useId();
  const [level, setLevel] = useState(profile.level);
  const [min, setMin] = useState(String(profile.preferredSessionMin ?? ''));
  const [auto, setAuto] = useState(profile.autoPlan ?? false);
  const minutes = min.trim() === '' ? undefined : Number(min);
  const wrong = minutes !== undefined && !(Number.isInteger(minutes) && minutes >= 1);
  const choice = (name: string, checked: boolean, text: string, onChange: () => void) => (
    <label key={text} className="choice">
      <input type="radio" name={`${id}-${name}`} checked={checked} onChange={onChange} />
      <span>{text}</span>
    </label>
  );
  return (
    <div className="card stack">
      <fieldset className="choices">
        <legend>{t('profile.level')}</legend>
        {LEVELS.map((l) =>
          choice('level', level === l, t(`profile.levels.${l}`), () => {
            setLevel(l);
            void updateProfile(db, profile.id, { ...editable(profile), level: l }, toIsoDate(new Date()));
          }),
        )}
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-min`}>{t('profile.sessionMin')}</label>
        <input
          id={`${id}-min`}
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          aria-describedby={`${id}-min-hint`}
          aria-invalid={wrong || undefined}
          value={min}
          onChange={(e) => {
            setMin(e.target.value);
            const n = e.target.value.trim() === '' ? undefined : Number(e.target.value);
            if (n === undefined || (Number.isInteger(n) && n >= 1))
              void savePreferences(db, profile.id, { ...prefsOf(profile), sessionMin: n });
          }}
        />
        <p id={`${id}-min-hint`} className="muted small">
          {t('profile.sessionMinHint')}
        </p>
        {wrong && (
          <p className="error" role="alert">
            {t('errors.sessionMin')}
          </p>
        )}
      </div>
      <fieldset className="choices" aria-describedby={`${id}-auto-hint`}>
        <legend>{t('interview.auto.title', who(profile))}</legend>
        {([true, false] as const).map((on) =>
          choice('auto', auto === on, t(on ? 'interview.auto.yes' : 'interview.auto.no'), () => {
            setAuto(on);
            void savePreferences(db, profile.id, { ...prefsOf(profile), autoPlan: on });
          }),
        )}
      </fieldset>
      <p id={`${id}-auto-hint`} className="muted small">
        {t('interview.auto.hint')}
      </p>
    </div>
  );
}

/** "Freeletics Coach": the days Weekbeat plans around, in a form with a button of its own. */
export function CoachCard({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const id = useId();
  const places = useLiveQuery(() => db.places.toArray(), []);
  const programmes = useLiveQuery(() => db.programmes.where('profileId').equals(profile.id).toArray(), [profile.id]);
  const existing = programmes?.find((p) => p.connectorId === COACH_ID);
  const [edited, setEdited] = useState<CoachDraft>();
  const [invalid, setInvalid] = useState<string>();
  const [saved, setSaved] = useState(false);
  if (!places || !programmes) return null;
  const coach = edited ?? coachDraftOf(existing, profile.preferredSessionMin);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const field = coachDraftError(coach);
    setInvalid(field);
    if (field) return;
    if (coach.use)
      await saveProgramme(
        db,
        coachProgramme(profile.id, {
          daysPerWeek: Number(coach.daysPerWeek),
          durationMin: Number(coach.durationMin),
          kind: coach.kind,
          // Only places that still exist (one may have been deleted under "Orte" meanwhile).
          weightPlaceIds:
            coach.kind === 'bodyweight' ? [] : coach.weightPlaceIds.filter((x) => places.some((p) => p.id === x)),
          weekdays: coach.weekdays,
        }),
      );
    else if (existing) await deleteProgramme(db, existing.id);
    setSaved(true);
  };
  return (
    <form className="card stack" aria-labelledby={`${id}-title`} noValidate onSubmit={(e) => void submit(e)}>
      <h3 id={`${id}-title`}>{t('interview.coach.title', who(profile))}</h3>
      <p className="muted" id={`${id}-hint`}>
        {t('interview.coach.hint')}
      </p>
      <CoachFields
        value={coach}
        onChange={(v) => {
          setEdited(v);
          setInvalid(undefined);
          setSaved(false);
        }}
        places={places}
        idPrefix={id}
        describedBy={`${id}-hint`}
        invalid={invalid}
      />
      {invalid && (
        <p className="error" role="alert">
          {t(`errors.${invalid}`)}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('common.save')}</button>
      </div>
      <p role="status" className="ok">
        {saved && t('me.saved')}
      </p>
    </form>
  );
}
