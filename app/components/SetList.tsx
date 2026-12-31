import { useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MAX_SONGS,
  SONG_TEXT_MAX,
  healthHold,
  isPaused,
  playing,
  setSongs,
  toIsoDate,
  type Aim,
  type AimSong,
  type Lang,
  type PlannedSnack,
  type Profile,
  type SongState,
} from '../../core/index.ts';
import { aimTitle, type AimFacts } from '../aim.ts';
import { collectSo, typedAmount } from '../collect.ts';
import { aimNow } from '../aimWeek.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { localeOf } from '../format.ts';
import { isPlain } from '../plain.ts';
import { mondayIso } from '../trackData.ts';
import { freshSongs, nextFor, songInput, songName, songSoFar, songsOf } from '../setList.ts';

/** A pad that fills up as a song gets done. */
export const SongPad = ({ state, now }: { state: SongState; now: boolean }) => (
  <span
    className={`song-pad ${state.finished ? 'done' : now ? 'now' : 'later'}`}
    style={{ '--part': state.done / state.target } as CSSProperties}
    aria-hidden="true"
  />
);

/**
 * "Deine Setliste" (#347): the small goals on the way to the one in front, one of them playing now with its next day in
 * the week. Weekbeat suggests them from the person's own amount; nothing counts before they take the list, and every
 * song can be changed, dropped or replaced by their own words.
 */
export function SetList({
  aim,
  profile,
  facts,
  own,
  onSay,
}: {
  aim: Aim;
  profile: Profile;
  facts: AimFacts & { snacks: readonly PlannedSnack[] };
  /** A goal from before there were goals in front gets its place first. */
  own: (aim: Aim) => Promise<Aim>;
  onSay: (text: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const today = toIsoDate(new Date());
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' });
  const words = isPlain(profile) ? 'plain' : 'music';
  const taken = !!aim.songs;
  /** The suggestion stays the same while the person looks at it. */
  const [offer] = useState(() => (taken ? [] : freshSongs(aim, profile, today, facts)));
  const shown: Aim = taken ? aim : { ...aim, songs: offer };
  const states = songsOf(shown, profile, today, facts);
  const now = playing(states);
  const input = songInput(shown, profile, today, facts);
  const save = async (songs: readonly AimSong[], text: string) => {
    try {
      const { id: aimId } = await own(aim);
      await setSongs(db, profile.id, aimId, songs);
      setEditing(false);
      setError('');
      onSay(text);
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const rests = isPaused(profile, today) || !!healthHold(profile);
  const next = now && !rests && nextFor(now, shown, today, facts.sessions, facts.snacks);
  const goal = aimNow(profile, mondayIso(new Date()), today, facts);
  const part = goal?.kind === 'number' ? Math.min(1, goal.done / goal.goal.target) : 0;
  const encore = taken && states.length > 0 && !now ? freshSongs(aim, profile, today, facts) : [];
  const more = encore.some((s) => !states.some((x) => x.song.id === s.id));
  if (!taken && offer.length === 0) return null;
  return (
    <section className="card stack set-list" aria-labelledby={`${id}-title`}>
      <div>
        <h3 id={`${id}-title`} ref={heading} tabIndex={-1}>
          {t(`setList.title.${words}`)}
        </h3>
        <p className="muted">{t(taken ? 'setList.how' : `setList.suggested.${words}`)}</p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {editing ? (
        <EditSongs
          aim={shown}
          states={states}
          onCancel={() => {
            setEditing(false);
            setError('');
          }}
          onSave={(songs) => save(songs, t('setList.saved'))}
        />
      ) : (
        <>
          <ol className="songs">
            {states.map((s) => {
              const plays = s === now;
              return (
                <li key={s.song.id} className={s.finished ? 'done' : plays ? 'now' : 'later'}>
                  <SongPad state={s} now={plays} />
                  <div>
                    {plays && <span className="song-now">{t(`setList.now.${words}`)}</span>}
                    <strong>{songName(s.song, aim, t, lang)}</strong>
                    {/* What waits says only its name, so there is one thing to look at. */}
                    {(plays || s.finished) && <span className="small">{songSoFar(s, input, t, lang)}</span>}
                    {plays && next && (
                      <span className="small">{t('setList.next', { day: day.format(new Date(`${next}T12:00`)) })}</span>
                    )}
                    {plays && taken && !rests && !next && s.song.kind !== 'own' && (
                      <a href="#/woche">{t('setList.toWeek')}</a>
                    )}
                    {taken && s.song.kind === 'own' && !s.finished && (
                      <button
                        type="button"
                        className="ghost"
                        aria-label={t('setList.tickLabel', { name: s.song.text })}
                        onClick={() =>
                          void save(
                            aim.songs!.map((x) => (x.id === s.song.id ? { ...x, doneOn: today } : x)),
                            t('setList.ticked', { name: s.song.text }),
                          )
                        }
                      >
                        {t('setList.tick')}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
            <li className="finale">
              <span className="song-pad finale" style={{ '--part': part } as CSSProperties} aria-hidden="true" />
              <div>
                <span className="small">{t(`setList.finale.${words}`)}</span>
                <strong>{aimTitle(aim, profile, t, lang)}</strong>
                {goal?.kind === 'number' && <span className="small">{collectSo(t, lang, goal.goal, goal.done)}</span>}
              </div>
            </li>
          </ol>
          {taken && states.length > 0 && !now && <p>{t(`setList.all.${words}`)}</p>}
          <div className="actions">
            {!taken && (
              <button type="button" className="cta" onClick={() => void save(offer, t('setList.saved'))}>
                {t('setList.take')}
              </button>
            )}
            {more && (
              <button type="button" className="cta" onClick={() => void save(encore, t('setList.saved'))}>
                {t(`setList.encore.${words}`)}
              </button>
            )}
            <button type="button" className="ghost" onClick={() => setEditing(true)}>
              {t('setList.edit')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const amounts = (songs: readonly AimSong[]) =>
  Object.fromEntries(songs.flatMap((s) => (s.target === undefined ? [] : [[s.id, String(s.target)]])));

/** Other amounts, fewer songs, or one in the person's own words. */
function EditSongs({
  aim,
  states,
  onSave,
  onCancel,
}: {
  aim: Aim;
  states: readonly SongState[];
  onSave: (songs: AimSong[]) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const [songs, setSongsHere] = useState(() => states.map((s) => s.song));
  const [typed, setTyped] = useState<Record<string, string>>(() => amounts(states.map((s) => s.song)));
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const finished = (s: AimSong) => states.some((x) => x.song.id === s.id && x.finished);
  const withText = (): AimSong[] =>
    text.trim() ? [...songs, { id: crypto.randomUUID(), kind: 'own', text: text.trim(), mine: true }] : [...songs];
  const add = () => {
    if (!text.trim()) return;
    setSongsHere(withText());
    setText('');
    field.current?.focus();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave(
      withText().map((s) => {
        const now = typed[s.id];
        if (s.target === undefined || now === undefined || now === String(s.target)) return s;
        // Kilometres in one go may have a part, "7,5"; everything else is counted whole.
        const target = s.kind === 'once' ? Number(now.trim().replace(',', '.')) : typedAmount(now);
        return { ...s, target, mine: true as const };
      }),
    );
  };
  return (
    <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
      <ul className="songs editing">
        {songs.map((s) => {
          const name = songName(s, aim, t, lang);
          return (
            <li key={s.id}>
              <div>
                <strong id={`${id}-${s.id}`}>{name}</strong>
                {s.target !== undefined && !finished(s) && (
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={t('setList.amount', { name })}
                    value={typed[s.id] ?? ''}
                    onChange={(e) => setTyped({ ...typed, [s.id]: e.target.value })}
                  />
                )}
              </div>
              <button
                type="button"
                className="ghost"
                aria-label={t('setList.dropLabel', { name })}
                onClick={() => {
                  setSongsHere(songs.filter((x) => x.id !== s.id));
                  field.current?.focus();
                }}
              >
                {t('setList.drop')}
              </button>
            </li>
          );
        })}
      </ul>
      {songs.length < MAX_SONGS && (
        <div className="field">
          <label htmlFor={`${id}-own`}>{t('setList.own')}</label>
          <div className="song-add">
            <input
              id={`${id}-own`}
              ref={field}
              autoComplete="off"
              maxLength={SONG_TEXT_MAX}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !text.trim()) return;
                e.preventDefault();
                add();
              }}
            />
            <button type="button" className="ghost" onClick={add}>
              {t('setList.add')}
            </button>
          </div>
        </div>
      )}
      <div className="actions">
        <button type="submit" className="cta">
          {t('common.save')}
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
