import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ValidationError,
  getHousehold,
  toIsoDate,
  updateProfile,
  type Id,
  type Lang,
  type NewProfile,
  type Profile,
} from '../../core/index.ts';
import { DataCard } from '../components/DataCard.tsx';
import { HealthPauseCard } from '../components/HealthPauseCard.tsx';
import { StartOverCard } from '../components/StartOverCard.tsx';
import { WeatherCard } from '../components/WeatherCard.tsx';
import { CalendarCard } from '../components/CalendarCard.tsx';
import { HomeAssistantCard } from '../components/HomeAssistantCard.tsx';
import { GoogleCalendarCard } from '../components/GoogleCalendarCard.tsx';
import { GarminCard } from '../components/GarminCard.tsx';
import { LookCard } from '../components/LookCard.tsx';
import { AudienceSwitch } from '../components/AudienceSwitch.tsx';
import { HumourCard } from '../components/HumourCard.tsx';
import { GameSettings } from '../components/GameSettings.tsx';
import { GearCard } from '../components/GearCard.tsx';
import { Band } from './Band.tsx';
import { Setup } from './Setup.tsx';
import { CoachCard, SessionsCard, SportsCard, TimesCard } from '../components/PrefCards.tsx';
import { ProfileFields } from '../components/ProfileFields.tsx';
import { SETTINGS_HASH, type MePart } from '../mePages.ts';
import { db } from '../db.ts';
import { LANGS, setLang } from '../i18n/index.ts';
import { goalText, sessionsText } from '../meValues.ts';
import { editable, isUnnamed, who } from '../person.ts';

type Editing = { kind: 'new' } | { kind: 'ownName' } | { kind: 'edit'; id: Id } | null;

/** Pages about the person shown; with more people the heading says whose they are. */
const ofOne: readonly MePart[] = ['mix', 'sports', 'times', 'sessions', 'coach', 'look'];

/** One page behind "Ich" (#190). Cards with a title of their own need no second one on the page. */
export function Settings({
  part,
  profiles,
  active,
  onSelect,
}: {
  part: MePart;
  profiles: Profile[];
  active: Profile;
  onSelect: (id: Id) => void;
}) {
  const { t } = useTranslation();
  const household = useLiveQuery(() => getHousehold(db), []);
  // Opened from further down another page: start at the top (braces: see PathDetail).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [part]);
  /** Somebody who joins answers the same questions as the first person (#288). */
  const [joining, setJoining] = useState<string>();
  if (joining)
    return (
      <Setup
        person={{ name: joining, onBack: () => setJoining(undefined) }}
        onStart={() => undefined}
        onDone={(id, target = '#/') => {
          onSelect(id);
          location.hash = target;
        }}
      />
    );
  const own = part === 'health' ? 'health.title' : part === 'gear' ? 'gear.title' : undefined;
  return (
    <section aria-labelledby="settings-title" className="stack">
      <p>
        <a href={SETTINGS_HASH}>‹ {t('me.settings')}</a>
      </p>
      <h2 id="settings-title" className={own ? 'sr-only' : undefined}>
        {t(own ?? `me.links.${part}`)}
        {ofOne.includes(part) && profiles.length > 1 && <span className="muted"> · {active.name}</span>}
      </h2>
      {part === 'health' ? (
        <HealthPauseCard profiles={profiles} />
      ) : part === 'people' ? (
        <PeopleCard profiles={profiles} onJoin={setJoining} onSelect={onSelect} />
      ) : part === 'mix' ? (
        <Band key={active.id} profile={active} />
      ) : part === 'sports' ? (
        <SportsCard key={active.id} profile={active} />
      ) : part === 'times' ? (
        <TimesCard key={active.id} profile={active} />
      ) : part === 'sessions' ? (
        <SessionsCard key={active.id} profile={active} />
      ) : part === 'coach' ? (
        <CoachCard key={active.id} profile={active} />
      ) : part === 'gear' ? (
        <GearCard />
      ) : part === 'connect' ? (
        <>
          <GarminCard profiles={profiles} />
          <GoogleCalendarCard profiles={profiles} />
          <CalendarCard profiles={profiles} />
          <WeatherCard />
          <HomeAssistantCard profiles={profiles} />
        </>
      ) : part === 'look' ? (
        <LookCard key={active.id} profile={active} />
      ) : part === 'game' ? (
        <>
          {household && <GameSettings mode={household.gameMode} profiles={profiles} active={active} />}
          <HumourCard profiles={profiles} />
          <AudienceSwitch profiles={profiles} />
        </>
      ) : (
        <>
          <LanguageCard />
          <DataCard />
          <StartOverCard key={active.id} profile={active} />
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

function PeopleCard({
  profiles,
  onJoin,
  onSelect,
}: {
  profiles: Profile[];
  onJoin: (name: string) => void;
  onSelect: (id: Id) => void;
}) {
  const { t } = useTranslation();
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
              <span className="muted"> · {[goalText(t, p), sessionsText(t, p)].join(' · ')}</span>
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
                onClick={() => {
                  onSelect(p.id);
                  location.hash = SETTINGS_HASH;
                }}
              >
                {t('settings.openPrefs', who(p))}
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
        <NameForm
          key="own"
          title={t('settings.ownName.title')}
          why={t('settings.ownName.why')}
          label={t('settings.ownName.label')}
          onCancel={() => setEditing(null)}
          onSubmit={async (name) => {
            await updateProfile(db, unnamed.id, { ...editable(unnamed), name }, toIsoDate(new Date()));
            setEditing({ kind: 'new' });
          }}
        />
      )}
      {editing?.kind === 'new' && (
        <NameForm
          key="new"
          title={t('settings.addPerson')}
          why={t('settings.newPerson')}
          label={t('profile.name')}
          onCancel={() => setEditing(null)}
          onSubmit={onJoin}
        />
      )}
      {editing?.kind === 'edit' && <PersonEdit id={editing.id} profiles={profiles} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** The setup asked no name (#220); with a second person both need one, so the first is asked here too. */
function NameForm({
  title,
  why,
  label,
  onSubmit,
  onCancel,
}: {
  title: string;
  why: string;
  label: string;
  onSubmit: (name: string) => void | Promise<void>;
  onCancel: () => void;
}) {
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
    await onSubmit(name.trim());
  };
  return (
    <form className="subcard" onSubmit={(e) => void submit(e)} noValidate>
      <h4>{title}</h4>
      <p className="muted">{why}</p>
      <div className="field">
        <label htmlFor={`${id}-name`}>{label}</label>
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
      onCancel={onClose}
      onSubmit={async (v) => {
        await updateProfile(db, id, v, toIsoDate(new Date()));
        onClose();
      }}
    />
  );
}

function PersonForm({
  title,
  initial,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: NewProfile;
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
      <ProfileFields value={value} onChange={setValue} />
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
