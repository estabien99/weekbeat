import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  NAME_MAX,
  WHERE_MAX,
  otherDays,
  replan,
  setMeet,
  toIsoDate,
  weekOf,
  type Lang,
  type Meet,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { isUnnamed } from '../person.ts';
import { localDateTime, localeOf } from '../format.ts';
import { inviteLink } from '../invite.ts';
import { TIMES_MAX, nextTime } from '../meetTimes.ts';
import { loadPlanInput } from '../planInput.ts';
import { shareText } from '../shareText.ts';

/** "Mit Alex · Stadtpark" on a session; nothing when nobody was asked. */
export function MeetLine({ s }: { s: Pick<PlannedSession, 'meet'> }) {
  const { t } = useTranslation();
  if (!s.meet) return null;
  const { asked, times, where } = s.meet;
  const who = asked
    ? times
      ? t('meet.openTimes', { count: times.length })
      : t('meet.open')
    : s.meet.with
      ? t('meet.with', { name: s.meet.with })
      : t('meet.set');
  return <p className="meet">{where ? `${who} · ${where}` : who}</p>;
}

/** The free slots the planner sees for this session in its week, its best ones first. */
async function freeTimes(s: PlannedSession, now: string): Promise<string[]> {
  const input = await loadPlanInput(toIsoDate(weekOf(new Date(`${s.start.slice(0, 10)}T12:00`))[0]!), now);
  const req = { sessionId: s.id, notBefore: now };
  return [...replan(input, req), ...otherDays(input, req)].flatMap((o) =>
    o.kind === 'new-slot' ? [o.session.start.slice(0, 16)] : [],
  );
}

const OTHER = 'other';

/**
 * Asks a friend along (#230): a message with a link for the share menu, with one time or up to three to choose from,
 * and what they answered.
 */
export function AskAlong({
  s,
  profile,
  place,
  onDone,
  onClose,
}: {
  s: PlannedSession;
  profile: Profile;
  /** The session's place, offered as the place to meet. */
  place?: string;
  /** `start` is when they meet, once that is settled. */
  onDone: (text: string, start?: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [where, setWhere] = useState(s.meet?.where ?? place ?? '');
  const [time, setTime] = useState(s.start.slice(11, 16));
  const [now] = useState(() => localDateTime(new Date()));
  const today = now.slice(0, 10);
  const ownDay = s.start.slice(0, 10);
  // More times to choose from, on the days left in the session's week. A date that is set has one time.
  const canChoose = !s.meet || !!s.meet.asked;
  const days = weekOf(new Date(`${ownDay}T12:00`))
    .map(toIsoDate)
    .filter((d) => d >= today);
  const [more, setMore] = useState(() =>
    (s.meet?.times ?? [])
      .filter((x) => x !== s.start.slice(0, 16))
      .map((x) => ({ day: x.slice(0, 10), time: x.slice(11) })),
  );
  const change = (i: number, over: { day?: string; time?: string }) =>
    setMore(more.map((x, n) => (n === i ? { ...x, ...over } : x)));
  // Which of the suggested times they agreed on, or another one.
  const suggestedTimes = s.meet?.asked ? s.meet.times : undefined;
  // Back with the answer: it comes first, and what was asked waits below. Stays put while the panel is open.
  const [answerFirst] = useState(!!suggestedTimes);
  const [agreed, setAgreed] = useState('');
  const [otherDay, setOtherDay] = useState(ownDay);
  const [otherTime, setOtherTime] = useState(s.start.slice(11, 16));
  const [named, setNamed] = useState(false);
  const [friend, setFriend] = useState(s.meet?.with ?? '');
  // The person's own words, once they changed the message.
  const [own, setOwn] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string; link?: true } | null>(null);

  const activity = activityCatalogue.find((a) => a.id === s.activityTypeId)?.name[lang] ?? '';
  const dayFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' });
  const dayName = (iso: string) => dayFmt.format(new Date(`${iso.slice(0, 10)}T12:00`));
  const day = dayName(ownDay);
  const shortFmt = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: 'numeric', month: 'short' });
  const shortDay = (iso: string) => shortFmt.format(new Date(`${iso}T12:00`));
  const when = (iso: string) => t('meet.when', { day: dayName(iso), time: iso.slice(11, 16) });
  const at = where.trim();
  const starts = [...new Set([`${ownDay}T${time}`, ...(canChoose ? more : []).map((x) => `${x.day}T${x.time}`)])];
  const what = { activity: s.booking?.name ?? activity, count: s.durationMin };
  const suggested = [
    starts.length > 1
      ? `${t('meet.messageTimes', what)}\n${[...starts]
          .sort()
          .map((x) => `• ${when(x)}`)
          .join('\n')}\n`
      : t('meet.message', { ...what, day, time }),
    ...(at ? [t('meet.messageWhere', { where: at })] : []),
    ...(named ? [t('meet.messageFrom', { name: profile.name })] : []),
  ]
    .join(' ')
    .replace(/\n /g, '\n')
    .trim();
  const text = own ?? suggested;
  const link = inviteLink({
    activityTypeId: s.activityTypeId,
    starts,
    durationMin: s.durationMin,
    ...(at ? { where: at } : {}),
    ...(named ? { from: profile.name } : {}),
  });
  const meet = (over: Partial<Meet>): Meet => ({ ...(at ? { where: at } : {}), ...over });

  const problem = (key: string) => {
    setStatus({ ok: false, text: t(key) });
    return true;
  };
  const noTime = () => !time && problem('errors.time');

  const addTime = async () => {
    setStatus(null);
    const used = [`${ownDay}T${time}`, ...more.map((x) => `${x.day}T${x.time}`)];
    // Without the planner's help the next days are still there.
    const free = await freeTimes(s, now).catch(() => []);
    const next = nextTime(used, free, days, now);
    setMore((all) => (all.length < TIMES_MAX - 1 ? [...all, { day: next.slice(0, 10), time: next.slice(11) }] : all));
  };

  const send = async () => {
    if (noTime() || (canChoose && more.some((x) => !x.time) && problem('errors.time'))) return;
    // One time that is over may stay as it always could; among several it would be no choice.
    if (starts.length > 1 && starts.some((x) => x <= localDateTime(new Date())) && problem('meet.past')) return;
    try {
      const how = await shareText(`${text.trim()}\n${link}`);
      if (how === 'cancelled') return;
      // Asking again about a date that is set changes nothing about it.
      if (!s.meet || s.meet.asked) await setMeet(db, s.id, meet({ asked: true, times: [...starts].sort() }), starts[0]);
      setStatus({ ok: true, text: t(how === 'copied' ? 'meet.copied' : 'meet.sent') });
    } catch {
      setStatus({ ok: false, text: t('meet.failed'), link: true });
    }
  };
  const yes = async (e: FormEvent) => {
    e.preventDefault();
    if (suggestedTimes) {
      if (!agreed && problem('meet.pickFirst')) return;
      if (agreed === OTHER && !otherTime && problem('errors.time')) return;
    } else if (noTime()) return;
    const start = !suggestedTimes ? `${ownDay}T${time}` : agreed === OTHER ? `${otherDay}T${otherTime}` : agreed;
    await setMeet(db, s.id, meet({ with: friend }), start);
    onDone(t('meet.saved'), start);
  };

  const ask = (
    <>
      <div className="field">
        <label htmlFor={`${id}-time`}>
          {canChoose && more.length > 0 ? t('meet.firstTime', { day }) : t('manualLog.time')}
        </label>
        <input id={`${id}-time`} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
      {canChoose &&
        more.map((x, i) => (
          <fieldset key={i} className="meet-time">
            <legend>{t('meet.option', { n: i + 2 })}</legend>
            <DayTime id={`${id}-${i}`} days={days} dayName={shortDay} value={x} onChange={(over) => change(i, over)} />
            <button
              type="button"
              className="ghost"
              aria-label={t('meet.removeLabel', { n: i + 2 })}
              onClick={() => {
                setMore(more.filter((_, n) => n !== i));
                heading.current?.focus();
              }}
            >
              {t('meet.remove')}
            </button>
          </fieldset>
        ))}
      {canChoose && more.length < TIMES_MAX - 1 && (
        <div className="actions">
          <button type="button" className="ghost" onClick={() => void addTime()}>
            {t('meet.addTime')}
          </button>
        </div>
      )}
      <div className="field">
        <label htmlFor={`${id}-where`}>{t('meet.where')}</label>
        <input
          id={`${id}-where`}
          autoComplete="off"
          maxLength={WHERE_MAX}
          value={where}
          onChange={(e) => setWhere(e.target.value)}
        />
      </div>
      {!isUnnamed(profile) && (
        <label className="choice">
          <input type="checkbox" checked={named} onChange={(e) => setNamed(e.target.checked)} />
          <span>{t('meet.addName', { name: profile.name })}</span>
        </label>
      )}
      <div className="field">
        <label htmlFor={`${id}-text`}>{t('meet.text')}</label>
        <textarea
          id={`${id}-text`}
          rows={starts.length > 1 ? 6 : 3}
          value={text}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setOwn(e.target.value)}
        />
        <p id={`${id}-hint`} className="muted small">
          {t('meet.linkHint')}
        </p>
      </div>
      <div className="actions">
        <button type="button" className={s.meet ? 'ghost' : 'cta'} onClick={() => void send()}>
          {t('meet.send')}
        </button>
      </div>
    </>
  );
  const says = (
    <>
      <p role={status && !status.ok ? 'alert' : 'status'} className={status && !status.ok ? 'error' : 'ok'}>
        {status?.text}
      </p>
      {status?.link && <p className="invite-link">{link}</p>}
    </>
  );
  const answer = (
    <form className="meet-answer" onSubmit={(e) => void yes(e)} noValidate>
      <h5>{t('meet.answer')}</h5>
      {suggestedTimes && (
        <fieldset className="choices">
          <legend>{t('meet.agreed')}</legend>
          {[...suggestedTimes, OTHER].map((x) => (
            <label key={x} className="choice">
              <input
                type="radio"
                name={`${id}-agreed`}
                checked={agreed === x}
                onChange={() => {
                  setAgreed(x);
                  setStatus(null);
                }}
              />
              <span>{x === OTHER ? t('meet.otherTime') : when(x)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {suggestedTimes && agreed === OTHER && (
        <DayTime
          id={`${id}-other`}
          days={days}
          dayName={shortDay}
          value={{ day: otherDay, time: otherTime }}
          onChange={(x) => {
            if (x.day !== undefined) setOtherDay(x.day);
            if (x.time !== undefined) setOtherTime(x.time);
          }}
        />
      )}
      <div className="field">
        <label htmlFor={`${id}-friend`}>{t('meet.who')}</label>
        <input
          id={`${id}-friend`}
          autoComplete="off"
          maxLength={NAME_MAX}
          value={friend}
          onChange={(e) => setFriend(e.target.value)}
        />
        <p className="muted small">{t('meet.whoHint')}</p>
      </div>
      <div className="actions">
        <button type="submit" className={s.meet ? 'cta' : 'ghost'}>
          {t('meet.yes')}
        </button>
        {s.meet && (
          <button
            type="button"
            className="ghost"
            onClick={async () => {
              await setMeet(db, s.id, undefined);
              onDone(t('meet.noSaved'));
            }}
          >
            {t('meet.no')}
          </button>
        )}
        <button type="button" className="ghost" onClick={onClose}>
          {t('meet.close')}
        </button>
      </div>
    </form>
  );

  return (
    <section className="subcard" aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t('meet.ask')}
      </h4>
      {answerFirst ? (
        <>
          {answer}
          {says}
          <details>
            <summary>{t('meet.askAgain')}</summary>
            <div className="meet-again">{ask}</div>
          </details>
        </>
      ) : (
        <>
          {ask}
          {says}
          {answer}
        </>
      )}
    </section>
  );
}

/** A day of the week and a time, side by side. */
function DayTime({
  id,
  days,
  dayName,
  value,
  onChange,
}: {
  id: string;
  days: string[];
  dayName: (iso: string) => string;
  value: { day: string; time: string };
  onChange: (x: { day?: string; time?: string }) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="day-time">
      <div className="field">
        <label htmlFor={`${id}-day`}>{t('manualLog.day')}</label>
        <select id={`${id}-day`} value={value.day} onChange={(e) => onChange({ day: e.target.value })}>
          {(days.includes(value.day) ? days : [value.day, ...days]).map((d) => (
            <option key={d} value={d}>
              {dayName(d)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-at`}>{t('manualLog.time')}</label>
        <input id={`${id}-at`} type="time" value={value.time} onChange={(e) => onChange({ time: e.target.value })} />
      </div>
    </div>
  );
}
