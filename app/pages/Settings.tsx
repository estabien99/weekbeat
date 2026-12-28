import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  addProfile,
  getAvailability,
  getHousehold,
  isMix,
  setGameEnabled,
  setGameMode,
  setFixedDates,
  setWindows,
  toIsoDate,
  updateProfile,
  type Id,
  type Lang,
  type NewProfile,
  type Profile,
} from '../../core/index.ts';
import { DataCard } from '../components/DataCard.tsx';
import { HealthCheck } from '../components/HealthCheck.tsx';
import { HealthPauseCard } from '../components/HealthPauseCard.tsx';
import { WeatherCard } from '../components/WeatherCard.tsx';
import { CalendarCard } from '../components/CalendarCard.tsx';
import { GarminCard } from '../components/GarminCard.tsx';
import { LookCard } from '../components/LookCard.tsx';
import { HumourCard } from '../components/HumourCard.tsx';
import { FixedDates } from '../components/FixedDates.tsx';
import { GearCard } from '../components/GearCard.tsx';
import { Interview } from '../components/Interview.tsx';
import { AvailabilityEditor } from '../components/AvailabilityEditor.tsx';
import { Band } from './Band.tsx';
import { ProfileFields } from '../components/ProfileFields.tsx';
import { ME_HASH, type MePart } from '../mePages.ts';
import { emptyProfile } from '../profileDefaults.ts';
import { db } from '../db.ts';
import { LANGS, setLang } from '../i18n/index.ts';
import { isUnnamed, who } from '../person.ts';

type Editing =
  | { kind: 'new' }
  | { kind: 'ownName' }
  | { kind: 'edit'; id: Id }
  | { kind: 'health'; id: Id }
  | { kind: 'times'; id: Id; next?: 'prefs' }
  | { kind: 'prefs'; id: Id }
  | null;

/** One page behind "Ich" (#190). Cards with a title of their own need no second one on the page. */
export function Settings({ part, profiles, active }: { part: MePart; profiles: Profile[]; active: Profile }) {
  const { t } = useTranslation();
  const household = useLiveQuery(() => getHousehold(db), []);
  // Opened from further down another page: start at the top (braces: see PathDetail).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [part]);
  const own = part === 'health' ? 'health.title' : part === 'gear' ? 'gear.title' : undefined;
  return (
    <section aria-labelledby="settings-title" className="stack">
      <p>
        <a href={ME_HASH}>‹ {t('nav.me')}</a>
      </p>
      <h2 id="settings-title" className={own ? 'sr-only' : undefined}>
        {t(own ?? (part === 'mix' ? 'band.title' : `me.links.${part}`))}
      </h2>
      {part === 'health' ? (
        <HealthPauseCard profiles={profiles} />
      ) : part === 'people' ? (
        <PeopleCard profiles={profiles} />
      ) : part === 'mix' ? (
        <Band key={active.id} profile={active} />
      ) : part === 'gear' ? (
        <GearCard />
      ) : part === 'connect' ? (
        <>
          <GarminCard profiles={profiles} />
          <CalendarCard profiles={profiles} />
          <WeatherCard />
        </>
      ) : part === 'look' ? (
        <LookCard key={active.id} profile={active} />
      ) : part === 'game' ? (
        <>
          {household && <GameSettings mode={household.gameMode} profiles={profiles} />}
          <HumourCard profiles={profiles} />
        </>
      ) : (
        <>
          <LanguageCard />
          <DataCard />
        </>
      )}
    </section>
  );
}

function LanguageCard() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  return (
    <div className="card">
      <h3>{t('settings.app')}</h3>
      <div className="field">
        <label htmlFor="ui-lang">{t('settings.language')}</label>
        <select id="ui-lang" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l === 'de' ? 'Deutsch' : 'English'}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function PeopleCard({ profiles }: { profiles: Profile[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const [editing, setEditing] = useState<Editing>(null);
  const unnamed = profiles.find(isUnnamed);
  return (
    <div className="card">
      <h3>{t('settings.people')}</h3>
      <ul className="people">
        {profiles.map((p) => (
          <li key={p.id}>
            <div>
              <strong>{p.name}</strong>
              <span className="muted">
                {' · '}
                {t(`profile.levels.${p.level}`)}
                {isMix(p.goals)
                  ? ` · ${t('band.summary', { count: p.goals.length })}`
                  : p.goals[0] &&
                    ` · ${t('profile.goalSummary', { count: p.goals[0].target, kind: t(`profile.goalKinds.${p.goals[0].kind}`) })}`}
                {` · ${
                  p.preferredSessionMin !== undefined
                    ? t('profile.sessionMinSummary', { count: p.preferredSessionMin })
                    : t('profile.sessionMinAuto')
                }`}
                {p.autoPlan && ` · ${t('profile.autoPlanOn')}`}
              </span>
            </div>
            <div className="actions">
              <button
                type="button"
                className="ghost"
                aria-label={t('settings.editPerson', who(p))}
                onClick={() => setEditing({ kind: 'edit', id: p.id })}
              >
                {t('settings.editPerson', who(p))}
              </button>
              <button
                type="button"
                className="ghost"
                aria-label={t('settings.editTimes', who(p))}
                onClick={() => setEditing({ kind: 'times', id: p.id })}
              >
                {t('settings.editTimes', who(p))}
              </button>
              <button
                type="button"
                className="ghost"
                aria-label={t('settings.editPrefs', who(p))}
                onClick={() => setEditing({ kind: 'prefs', id: p.id })}
              >
                {t('settings.editPrefs', who(p))}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {editing === null && (
        <button type="button" onClick={() => setEditing({ kind: unnamed ? 'ownName' : 'new' })}>
          {t('settings.addPerson')}
        </button>
      )}
      {editing?.kind === 'ownName' && unnamed && (
        <OwnName profile={unnamed} onDone={() => setEditing({ kind: 'new' })} onCancel={() => setEditing(null)} />
      )}
      {editing?.kind === 'new' && (
        <PersonForm
          title={t('settings.addPerson')}
          initial={emptyProfile(lang)}
          onCancel={() => setEditing(null)}
          onSubmit={async (v) => {
            const p = await addProfile(db, v);
            setEditing({ kind: 'health', id: p.id });
          }}
        />
      )}
      {editing?.kind === 'edit' && <PersonEdit id={editing.id} profiles={profiles} onClose={() => setEditing(null)} />}
      {editing?.kind === 'health' && (
        <NewPersonHealth
          id={editing.id}
          profiles={profiles}
          onDone={() => setEditing({ kind: 'times', id: editing.id, next: 'prefs' })}
        />
      )}
      {editing?.kind === 'times' && (
        <TimesEdit
          id={editing.id}
          profiles={profiles}
          onClose={() => setEditing(editing.next === 'prefs' ? { kind: 'prefs', id: editing.id } : null)}
        />
      )}
      {editing?.kind === 'prefs' && <PrefsEdit id={editing.id} profiles={profiles} onClose={() => setEditing(null)} />}
    </div>
  );
}

const MODES = ['solo', 'cooperative', 'off'] as const;

/** Game on or off (household and per person) and solo or cooperative (issue #7). Saves at once. */
function GameSettings({ mode, profiles }: { mode: string; profiles: Profile[] }) {
  const { t } = useTranslation();
  // Shown at once; the saved value follows through the live query (the controls are controlled).
  const [chosen, setChosen] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const current = chosen ?? mode;
  return (
    <div className="card">
      <h3 id="game-settings">{t('settings.game.title')}</h3>
      <fieldset className="choices">
        <legend>{t('settings.game.mode')}</legend>
        {MODES.map((m) => (
          <label key={m} className="choice">
            <input
              type="radio"
              name="game-mode"
              checked={current === m}
              onChange={() => {
                setChosen(m);
                void setGameMode(db, m);
              }}
            />
            <span>{t(`settings.game.modes.${m}`)}</span>
          </label>
        ))}
      </fieldset>
      {current !== 'off' && (
        <fieldset className="choices">
          <legend>{t('settings.game.people')}</legend>
          {profiles.map((p) => (
            <label key={p.id} className="choice">
              <input
                type="checkbox"
                checked={enabled[p.id] ?? p.game.enabled}
                onChange={(e) => {
                  setEnabled({ ...enabled, [p.id]: e.target.checked });
                  void setGameEnabled(db, p.id, e.target.checked);
                }}
              />
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="muted small">{t('settings.game.hint')}</p>
    </div>
  );
}

const editable = (p: Profile): NewProfile => ({
  name: p.name,
  lang: p.lang,
  level: p.level,
  goal: p.goals[0] ?? { kind: 'sessions', target: 3 },
  sessionMin: p.preferredSessionMin,
});

/** The setup asked no name (#220); with a second person both need one, so the first is asked here. */
function OwnName({ profile, onDone, onCancel }: { profile: Profile; onDone: () => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState('');
  const [error, setError] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isUnnamed({ name: name.trim() })) {
      setError(true);
      return;
    }
    await updateProfile(db, profile.id, { ...editable(profile), name }, toIsoDate(new Date()));
    onDone();
  };
  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate>
      <h4>{t('settings.ownName.title')}</h4>
      <p className="muted">{t('settings.ownName.why')}</p>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('settings.ownName.label')}</label>
        <input
          id={`${id}-name`}
          ref={field}
          value={name}
          required
          autoComplete="given-name"
          aria-invalid={error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(false);
          }}
        />
      </div>
      {error && (
        <p className="error" id={`${id}-error`} role="alert">
          {t('errors.name')}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('common.next')}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

function PersonEdit({ id, profiles, onClose }: { id: Id; profiles: Profile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const p = profiles.find((x) => x.id === id);
  if (!p) return null;
  return (
    <PersonForm
      title={t('settings.editPerson', who(p))}
      initial={editable(p)}
      withGoal={!isMix(p.goals)}
      onCancel={onClose}
      onSubmit={async (v) => {
        await updateProfile(db, id, v, toIsoDate(new Date()));
        onClose();
      }}
    />
  );
}

/** A new person answers the health self-check before their times and preferences. */
function NewPersonHealth({ id, profiles, onDone }: { id: Id; profiles: Profile[]; onDone: () => void }) {
  const { t } = useTranslation();
  const p = profiles.find((x) => x.id === id);
  if (!p) return null;
  return (
    <div className="subcard">
      <h4>{t('health.start', who(p))}</h4>
      <HealthCheck profile={p} onDone={onDone} />
    </div>
  );
}

function PrefsEdit({ id, profiles, onClose }: { id: Id; profiles: Profile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const p = profiles.find((x) => x.id === id);
  if (!p) return null;
  return (
    <div className="subcard">
      <h4>{t('settings.editPrefs', who(p))}</h4>
      <Interview profile={p} skipLabel={t('common.cancel')} onDone={onClose} onSkip={onClose} />
    </div>
  );
}

function TimesEdit({ id, profiles, onClose }: { id: Id; profiles: Profile[]; onClose: () => void }) {
  const { t } = useTranslation();
  const p = profiles.find((x) => x.id === id);
  const availability = useLiveQuery(() => getAvailability(db, id), [id]);
  if (!p || availability === undefined) return null;
  return (
    <div className="subcard">
      <h4>{t('settings.editTimes', who(p))}</h4>
      <AvailabilityEditor
        initial={availability.windows}
        withBreaks
        saveLabel={t('common.save')}
        onSave={async (w) => {
          await setWindows(db, id, w);
          onClose();
        }}
      />
      <button type="button" className="ghost" onClick={onClose}>
        {t('common.cancel')}
      </button>
      <h4>{t('fixed.title')}</h4>
      <p className="muted small">{t('fixed.hint')}</p>
      <FixedDates
        names
        value={p.fixedDates ?? []}
        likes={p.hobbies}
        onChange={(dates) => void setFixedDates(db, id, dates)}
      />
      <p className="muted small">{t('fixed.savedAtOnce')}</p>
    </div>
  );
}

function PersonForm({
  title,
  initial,
  withGoal = true,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: NewProfile;
  /** Not with several goals (#210): those have a page of their own. */
  withGoal?: boolean;
  onSubmit: (v: NewProfile) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onSubmit(value);
    } catch (err) {
      setError(err instanceof ValidationError ? t(`errors.${err.field}`, { defaultValue: err.message }) : String(err));
    }
  };
  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate>
      <h4>{title}</h4>
      <ProfileFields value={value} onChange={setValue} withGoal={withGoal} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit">{t('common.save')}</button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
