import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { focusRun, isPaused, type ActivityType, type Instrument, type Lang, type Profile } from '../../core/index.ts';
import { exerciseLibrary } from '../../exercises/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import { leadingAim } from '../aim.ts';
import {
  MOODS,
  crateFor,
  crateOf,
  goalOffers,
  gearText,
  recordHint,
  recordText,
  sportRecord,
  surpriseRecord,
  triedOf,
  type CrateInput,
  type CrateRecord,
  type Mood,
} from '../crate.ts';
import { crateWhy, forYou } from '../crateWhy.ts';
import { whyText } from '../crateWhyText.ts';
import { db } from '../db.ts';
import { localeOf } from '../format.ts';
import type { loadJourneyData } from '../journeyData.ts';
import { localIso } from '../otherWeek.ts';
import { meHash } from '../mePages.ts';
import { JOURNEY_HASH, RHYTHM_HASH } from '../pathPages.ts';
import { isPlain } from '../plain.ts';
import { plugNotes, pluggable, type Pluggable, type Practice } from '../plugIn.ts';
import type { PathWorld } from '../practiceData.ts';
import type { SportAmount } from '../sport.ts';
import type { SportDay } from '../sportDays.ts';
import { useRecordDrag } from '../useRecordDrag.ts';
import { sessionName } from '../sessionName.ts';
import { whenBreaks, whenDays } from '../whenDays.ts';
import { useBreakDays } from '../useBreakDays.ts';
import { BreakDays } from './BreakDays.tsx';
import { AskedSport, SportPicker } from './SportRecord.tsx';
import { WhenDays } from './WhenDays.tsx';
import { RecordCover } from './ui/RecordCover.tsx';

/** Covers shown at once: fewer for those who like it simple. */
const COVERS = { few: 2, many: 4 };

/** The record crate below the stage: flick through what else there is; one that is pulled out says what it brings. */
export function Crate({
  profile,
  today,
  world,
  data,
  place,
  onPlace,
  asked,
  onAsk,
  onPlug,
  onSport,
  onDrag,
}: {
  profile: Profile;
  today: string;
  world: PathWorld;
  data: Awaited<ReturnType<typeof loadJourneyData>> & Pick<CrateInput, 'gear'>;
  /** Only what plays at this place of the stage. */
  place?: Instrument;
  onPlace: (place: Instrument | undefined) => void;
  /** The record pulled out. */
  asked?: CrateRecord;
  onAsk: (record: CrateRecord | undefined) => void;
  onPlug: (record: Pluggable, when?: Practice) => void;
  onSport: (activity: ActivityType, amount: SportAmount, days: readonly SportDay[]) => void;
  /** A record is in the hand, maybe over the stage already. */
  onDrag: (drag: { item: CrateRecord; over: boolean } | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [mood, setMood] = useState<Mood>('you');
  const [page, setPage] = useState(0);
  /** The last surprise, so the next one is another. */
  const [last, setLast] = useState<string>();
  const { drag, ghost, area, onPointerDown, isTap } = useRecordDrag<CrateRecord>('.stage', onAsk);
  useEffect(() => onDrag(drag), [drag, onDrag]);
  const plain = isPlain(profile);
  const input = { profile, today, world, ...data, now: localIso(new Date()) };
  const crate = { ...crateOf(input), you: forYou(input) };
  const goal = leadingAim(profile);
  const moods = MOODS.filter((m) => crate[m].length > 0);
  const now = moods.includes(mood) ? mood : 'you';
  const records = place ? crateFor(place, input) : crate[now];
  const size = profile.style === 'simple' ? COVERS.few : COVERS.many;
  const pages = Math.max(1, Math.ceil(records.length / size));
  const from = (page % pages) * size;
  const covers = records.slice(from, from + size);
  const tried = triedOf({ profile, world, runs: data.runs });
  const turn = (to: Mood) => {
    if (asked) onAsk(undefined);
    onPlace(undefined);
    setMood(to);
    setPage(0);
  };
  const [seen, setSeen] = useState(place);
  if (place !== seen) {
    setSeen(place);
    setPage(0);
  }
  // So many sports would drown the rest: they surprise on their own page.
  const pool = place || now === 'sport' ? records : MOODS.flatMap((m) => (m === 'sport' ? [] : crate[m]));
  const surprise = () => {
    const pick = surpriseRecord(pool, last) ?? surpriseRecord(pool);
    if (!pick) return;
    setLast(pick.id);
    onAsk(pick);
  };

  return (
    <section className="crate" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} tabIndex={-1}>
        {t(plain ? 'crate.titlePlain' : 'crate.title')}
      </h3>
      <p className="muted" id={`${id}-mood`}>
        {place ? t('crate.for', { place: t(`stage.places.${place}`) }) : t('crate.intro')}
      </p>
      <div className="crate-moods" role="group" aria-labelledby={`${id}-mood`}>
        {moods.map((m) => (
          <button key={m} type="button" aria-pressed={!place && m === now} className="ghost" onClick={() => turn(m)}>
            {t(`crate.moods.${m === 'you' && goal && goal.kind !== 'open' ? 'goal' : m}`)}
          </button>
        ))}
      </div>
      {asked?.kind === 'sport' ? (
        <AskedSport
          key={asked.id}
          activity={asked.activity}
          profile={profile}
          today={today}
          why={whyText(crateWhy(asked, input), t, lang)}
          onPlug={onSport}
          onBack={() => onAsk(undefined)}
        />
      ) : asked ? (
        <Asked
          key={asked.id}
          record={asked}
          {...{ profile, today, world, data, onPlug }}
          onBack={() => onAsk(undefined)}
        />
      ) : (
        <>
          {covers.length > 0 ? (
            <ul className="crate-covers" ref={area}>
              {covers.map((r) => {
                const hint = recordHint(r, profile, t, lang);
                const why = whyText(crateWhy(r, input), t, lang);
                const lacks = r.kind === 'journey' && r.missing && hint?.text;
                const small = [why, why && !lacks ? '' : hint?.text].filter(Boolean).join(' · ');
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={drag?.item.id === r.id ? 'crate-cover out' : 'crate-cover'}
                      onPointerDown={(e) => onPointerDown(e, r)}
                      onClick={(e) => isTap(e) && onAsk(r)}
                    >
                      <span className="sleeve" aria-hidden="true">
                        <RecordCover record={r} />
                      </span>
                      <span>{recordText(r, t, lang).title}</span>
                      {small && <span className={why ? 'crate-hint star' : 'crate-hint'}>{small}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{t('crate.none')}</p>
          )}
          {!plain && covers.length > 0 && <p className="muted">{t('crate.drag')}</p>}
          {drag && (
            <div ref={ghost} className="crate-ghost" aria-hidden="true">
              <RecordCover record={drag.item} />
            </div>
          )}
          <div className="actions">
            {!isPaused(profile, today) && surpriseRecord(pool) && (
              <button type="button" className="ghost" onClick={surprise}>
                {t('crate.surprise')}
              </button>
            )}
            {pages > 1 && (
              <button type="button" className="ghost" onClick={() => setPage(page + 1)}>
                {t('crate.more')}
              </button>
            )}
          </div>
          {(place ? place !== 'percussion' : now === 'sport') && (
            <SportPicker
              sports={(place ? records : crate.sport).flatMap((r) => (r.kind === 'sport' ? [r.activity] : []))}
              onPick={(a) => onAsk(sportRecord(a))}
            />
          )}
          {!place && (now === 'short' || now === 'big') && (
            <p>
              <a href={now === 'short' ? JOURNEY_HASH : RHYTHM_HASH}>
                {t(now === 'short' ? 'crate.all' : 'crate.allRoutines')}
              </a>
            </p>
          )}
          {!place && tried.length > 0 && (
            <details className="crate-tried">
              <summary>{t('crate.tried')}</summary>
              <p className="muted">{t('crate.triedText')}</p>
              <ul>
                {tried.map((r) => (
                  <li key={r.id}>
                    <RecordCover record={r} />
                    {r.kind === 'sport' ? (
                      <span>{recordText(r, t, lang).title}</span>
                    ) : (
                      <a href={r.href}>{recordText(r, t, lang).title}</a>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

/** A record pulled out of the crate: what it asks, feeds, opens and brings along; nothing starts before the tap. */
function Asked({
  record,
  profile,
  today,
  world,
  data,
  onPlug,
  onBack,
}: {
  record: CrateRecord;
  profile: Profile;
  today: string;
  world: PathWorld;
  data: Awaited<ReturnType<typeof loadJourneyData>>;
  onPlug: (record: Pluggable, when?: Practice) => void;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const shown = recordText(record, t, lang);
  const why = whyText(crateWhy(record, { profile, today, world }), t, lang);
  const learning = focusRun({ journeys, ...data, exercises: exerciseLibrary })?.journey;
  const rests = isPaused(profile, today);
  const snacks = useLiveQuery(() => db.plannedSnacks.where('profileId').equals(profile.id).toArray(), [profile.id]);
  /** The days the person chose; until then the suggestion. */
  const [chosen, setChosen] = useState<readonly string[]>();
  const plug = pluggable(record) && !rests ? record : undefined;
  const notes =
    plug && snacks ? plugNotes(plug, { t, lang, profile, world, runs: data.runs, learning, snacks, today }) : [];
  const when =
    plug?.kind === 'journey' && snacks ? whenDays(plug.journey, profile, today, { ...data, snacks }) : undefined;
  // Breaks from before make room, so every day is free.
  const breaks = plug?.kind === 'routine' ? whenBreaks(plug.path, profile, today, []) : undefined;
  const breakState = useBreakDays(breaks);
  const on = chosen ?? when?.suggested ?? [];
  const goal = goalOffers(profile, today).some((r) => r.id === record.id);
  const askLabel = ({ session }: CrateRecord & { kind: 'meet' }) =>
    session
      ? t('crate.askFor', {
          name: sessionName(session, lang),
          day: new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(
            new Date(`${session.start.slice(0, 10)}T12:00`),
          ),
        })
      : t('crate.planFirst');
  return (
    <div className="mixer-lcd crate-asked">
      <h4 className="mixer-name" tabIndex={-1} data-shown={record.id}>
        {plug ? t('crate.with', { name: shown.title }) : shown.title}
      </h4>
      <dl>
        {why && (
          <div>
            <dt>{t('crate.why.title')}</dt>
            <dd>{why[0]!.toLocaleUpperCase(lang) + why.slice(1)}</dd>
          </div>
        )}
        {(['does', 'feeds', 'opens'] as const).map((k) => (
          <div key={k}>
            <dt>{t(`crate.${k}`)}</dt>
            <dd>{shown[k]}</dd>
          </div>
        ))}
      </dl>
      {record.kind === 'journey' && record.missing && (
        <p>
          {t('crate.missing', { gear: gearText(record.missing, t, lang) })}{' '}
          <a href={meHash('gear')}>{t('gear.link')}</a>
        </p>
      )}
      {when && (
        <WhenDays
          profile={profile}
          days={when.days}
          has={when.has}
          on={on}
          onChange={setChosen}
          text={t('when.text', { name: when.exercise.name[lang] })}
          suggested={!chosen && when.suggested.length > 0}
        />
      )}
      {breaks && <BreakDays profile={profile} when={breaks} state={breakState} />}
      {notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {rests && pluggable(record) && <p>{t('mixer.ask.rest')}</p>}
      <div className="mixer-acts">
        {plug && (
          <button
            type="button"
            className="main"
            onClick={() => onPlug(plug, when ? { exerciseId: when.exercise.id, on: [...on].sort() } : breakState.value)}
          >
            {t('mixer.plugIn')}
          </button>
        )}
        <button type="button" onClick={onBack}>
          {t('crate.putBack')}
        </button>
        <a className={plug ? undefined : 'main'} href={record.href}>
          {record.kind === 'meet' ? askLabel(record) : goal ? t('mixer.setUp') : t('crate.look', { name: shown.title })}
        </a>
      </div>
    </div>
  );
}
