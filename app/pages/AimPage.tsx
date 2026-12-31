import type { TFunction } from 'i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  endAim,
  markStep,
  noteOnAim,
  setAim,
  strengthHelps,
  toIsoDate,
  type Aim,
  type Lang,
  type Profile,
} from '../../core/index.ts';
import { journeys } from '../../exercises/journeys/index.ts';
import {
  QUESTIONS_HASH,
  aimDue,
  aimTitle,
  aimWhen,
  besides,
  draftOf,
  leadingAim,
  mayHaveDistance,
  missingIn,
  saveAim,
  sessionsLately,
  type AimDraft,
  type AimFacts,
} from '../aim.ts';
import { BIG_GOAL_HASH, reachOf } from '../bigGoal.ts';
import { AimFields } from '../components/AimFields.tsx';
import { AimLook, AimWentAsk } from '../components/AimLook.tsx';
import { FreeTimeNote } from '../components/FreeTimeNote.tsx';
import { RunPlanNote } from '../components/RunPlanNote.tsx';
import { SetList } from '../components/SetList.tsx';
import { SkillDays } from '../components/SkillDays.tsx';
import { Segmented } from '../components/ui/Segmented.tsx';
import { knowledgeRules } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { loadAimFacts } from '../journeyData.ts';
import { followGoal, hasSetList } from '../setList.ts';
import { useDateText } from '../useDateText.ts';

/** What the goal does to new suggestions, with the strength session next to a climbing goal (#365). */
const does = ({ kind, activityTypeId }: Pick<Aim, 'kind' | 'activityTypeId'>, t: TFunction): string =>
  t(`aim.does.${kind}`) +
  (kind === 'sport' && activityTypeId && strengthHelps(activityTypeId, knowledgeRules)
    ? ` ${t('aim.does.strength')}`
    : '');

/** "Dein Ziel" (#288): the one in front, those that wait, and those that are over. Changing it moves no session. */
export function AimPage({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const date = useDateText();
  const today = toIsoDate(new Date());
  const aim = leadingAim(profile);
  const [open, setOpen] = useState<'new' | 'change'>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  /** The question stays open while the person reads what easier or harder could mean. */
  const [looking, setLooking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const facts = useLiveQuery(() => loadAimFacts(profile.id), [profile.id]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  if (!facts) return null;
  const title = (a: Aim) => aimTitle(a, profile, t, lang);
  // The button or form that was used is gone: go on reading from the top.
  const say = (text: string) => {
    setOpen(undefined);
    setLooking(false);
    setError('');
    setMessage(text);
    heading.current?.focus();
    window.scrollTo(0, 0);
  };
  const act = async (fn: () => Promise<void>, text: string) => {
    try {
      await fn();
      say(text);
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  /** One from before there were goals in front gets its place first. */
  const own = async (a: Aim): Promise<Aim> => {
    if (a.id !== 'big') return a;
    const next = { ...a, id: crypto.randomUUID() };
    await setAim(db, profile.id, next, today);
    return next;
  };
  const due = aim && aimDue(aim, profile, today, facts);
  const big = aim?.kind === 'day' ? profile.bigGoal : undefined;
  const reach = big && due !== 'over' ? reachOf(big, profile.id, facts, today) : undefined;
  const journey = aim?.kind === 'skill' ? journeys.find((j) => j.id === aim.journeyId) : undefined;
  const marked = !!journey && facts.runs.some((r) => r.journeyId === journey.id && r.mark !== undefined);
  const note = async (what: Parameters<typeof noteOnAim>[3]) => {
    try {
      await noteOnAim(db, profile.id, (await own(aim!)).id, what);
      setError('');
      return true;
    } catch (e) {
      setError(errorText(t, e));
      return false;
    }
  };
  const next = besides(profile);
  const waiting = [...(next ? [next] : []), ...(profile.waitingAims ?? [])];
  const past = [...(profile.pastAims ?? [])].reverse();
  const asks = !aim || open;
  /** The small goals come first; changing the goal itself waits below them. */
  const withSongs = !open && hasSetList(aim) && due !== 'over' && due !== 'reached';
  const acts = aim && (
    <div className="actions">
      <button type="button" className={withSongs ? 'ghost' : 'cta'} onClick={() => setOpen('new')}>
        {t(aim.kind === 'open' ? 'aim.choose' : 'aim.other')}
      </button>
      {aim.kind !== 'open' && (
        <>
          <button type="button" className="ghost" onClick={() => setOpen('change')}>
            {t('aim.adjust')}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void act(async () => endAim(db, profile.id, (await own(aim)).id, today), t('aim.ended'))}
          >
            {t('aim.end')}
          </button>
        </>
      )}
    </div>
  );
  return (
    <section className="stack" aria-labelledby="aim-title">
      <div className="page-head">
        <h2 id="aim-title" ref={heading} tabIndex={-1}>
          {t('aim.page')}
        </h2>
        <p className="muted">{t('aim.intro')}</p>
      </div>
      <p role="status" className="ok">
        {message}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {aim && !open && (
        <article className="card stack" aria-labelledby="aim-now">
          <h3 id="aim-now">{title(aim)}</h3>
          {aimWhen(aim, t, today, date).map((x) => (
            <p key={x}>{x}</p>
          ))}
          {due === 'over' && <AimWentAsk aim={aim} onSay={(went) => void note({ went })} />}
          {due === 'reached' && <p>{t('aim.ask.reached')}</p>}
          {due === 'reached' && journey && markStep(journey) && (
            <p>
              <button type="button" className="ghost" onClick={() => setOpen('change')}>
                {t(marked ? 'aim.mark.more' : 'aim.mark.set')}
              </button>
            </p>
          )}
          {(due === 'look' || looking) && (
            <AimLook
              aim={aim}
              sessions={sessionsLately(facts.logs, today)}
              hasDistance={!!big}
              onLooked={() => {
                setLooking(true);
                return note({ lookedOn: today });
              }}
              onChange={() => {
                setLooking(false);
                setOpen('change');
              }}
              onDone={() => say(t('aim.look.stays'))}
            />
          )}
          {reach !== undefined && <FreeTimeNote km={reach} />}
          {(big ?? aim).activityTypeId === 'jogging' && due !== 'over' && (
            <RunPlanNote profile={profile} logs={facts.logs} />
          )}
          {!withSongs && due !== 'over' && <p className="muted">{does(aim, t)}</p>}
          {aim.kind === 'skill' && aim.journeyId && due !== 'reached' && (
            <SkillDays
              profile={profile}
              journeyId={aim.journeyId}
              today={today}
              onSaved={() => say(t('aim.skill.saved'))}
            />
          )}
          {mayHaveDistance(aim) && (
            <p>
              <a href={BIG_GOAL_HASH}>{t(profile.bigGoal ? 'aim.toWay' : 'aim.addDistance')}</a>
            </p>
          )}
          {!withSongs && acts}
        </article>
      )}
      {withSongs && (
        <>
          <SetList key={`${aim.id} ${!!aim.songs}`} {...{ aim, profile, facts, own }} onSay={say} />
          <section className="card stack" aria-labelledby="aim-turn">
            <h3 id="aim-turn">{t('aim.turn')}</h3>
            <p className="muted">{does(aim, t)}</p>
            {acts}
          </section>
        </>
      )}
      {asks && (
        <AimForm
          key={open ?? 'first'}
          profile={profile}
          facts={facts}
          today={today}
          old={open === 'change' ? aim : undefined}
          front={open === 'new' && aim && aim.kind !== 'open' ? title(aim) : undefined}
          onSaved={() => say(t('aim.saved'))}
          past={due === 'over' || due === 'reached'}
          focus={open !== undefined}
          onCancel={aim && (() => say(''))}
        />
      )}
      {!open && waiting.length > 0 && (
        <section className="card stack" aria-labelledby="aim-waiting">
          <h3 id="aim-waiting">{t('aim.waiting')}</h3>
          <ul className="aim-list">
            {waiting.map((a) => (
              <li key={a.id}>
                <strong>{title(a)}</strong>
                <div className="actions">
                  <button
                    type="button"
                    className="ghost"
                    aria-label={t('aim.frontLabel', { name: title(a) })}
                    onClick={() =>
                      void act(
                        () => setAim(db, profile.id, a.id === 'big' ? { ...a, id: crypto.randomUUID() } : a, today),
                        t('aim.saved'),
                      )
                    }
                  >
                    {t('aim.front')}
                  </button>
                  {a.id === 'big' ? (
                    <a href={BIG_GOAL_HASH}>{t('aim.toWay')}</a>
                  ) : (
                    <button
                      type="button"
                      className="ghost"
                      aria-label={t('aim.endLabel', { name: title(a) })}
                      onClick={() => void act(() => endAim(db, profile.id, a.id, today), t('aim.ended'))}
                    >
                      {t('aim.end')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!open && past.length > 0 && (
        <details className="card">
          <summary>{t('aim.past')}</summary>
          <ul>
            {past.map((a) => (
              <li key={`${a.id}-${a.endedOn}`}>
                {title(a)}{' '}
                <span className="muted small">
                  {t('aim.until', { date: date(a.endedOn) })}
                  {a.went && `, ${t(`aim.went.${a.went}.short`)}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!open && (
        <p>
          <a href={QUESTIONS_HASH}>{t('aim.questions')}</a>
        </p>
      )}
    </section>
  );
}

function AimForm({
  profile,
  facts,
  today,
  old,
  front,
  past,
  focus,
  onSaved,
  onCancel,
}: {
  profile: Profile;
  facts: AimFacts;
  today: string;
  /** The goal that is changed; without one it is a new one. */
  old?: Aim;
  /** Name of the goal in front, which then waits or is over. */
  front?: string;
  /** Its day has come and gone, or its number is reached. */
  past: boolean;
  /** The person asked for the form: it takes over from the button. */
  focus: boolean;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  const [draft, setDraft] = useState<AimDraft | undefined>(() => old && draftOf(old, profile, facts.runs));
  const [before, setBefore] = useState<'waits' | 'over'>(past ? 'over' : 'waits');
  const [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const missing = missingIn(draft);
    if (missing) {
      setError(t(`errors.${missing}`));
      return;
    }
    try {
      await saveAim(db, profile.id, draft, today, { old, before });
      if (old) await followGoal(db, profile.id, today, facts);
      onSaved();
    } catch (err) {
      setError(errorText(t, err));
    }
  };
  const inline = draft && !['fitter', 'week', 'open'].includes(draft.kind);
  return (
    <form className="card stack" aria-labelledby={`${id}-h`} onSubmit={(e) => void save(e)} noValidate>
      <h3 id={`${id}-h`} ref={heading} tabIndex={-1}>
        {t(old ? 'aim.adjust' : 'aim.ask.first')}
      </h3>
      <AimFields
        value={draft}
        onChange={(d) => {
          setDraft(d);
          setError('');
        }}
        likes={profile.hobbies}
        today={today}
        label={`${id}-h`}
        more
        profile={profile}
        error={inline ? error : undefined}
      />
      {front !== undefined && (
        <div className="field">
          <span aria-hidden="true">{t('aim.before.title', { name: front })}</span>
          <Segmented
            label={t('aim.before.title', { name: front })}
            options={(['waits', 'over'] as const).map((value) => ({ value, text: t(`aim.before.${value}`) }))}
            value={before}
            onChange={setBefore}
          />
        </div>
      )}
      {draft && <p>{does(draft, t)}</p>}
      <p className="muted small">{t('aim.stays')}</p>
      {error && !inline && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="cta" disabled={!draft}>
          {t('common.save')}
        </button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
