import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addOwnSession, type Lang, type Profile } from '../../core/index.ts';
import { writeCalendar } from '../../connectors/ical/icalWrite.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { endTime, localDateTime, localeOf } from '../format.ts';
import { inviteFromHash } from '../invite.ts';
import { saveTextFile } from '../saveFile.ts';
import { sessionName } from '../sessionName.ts';
import { shareText } from '../shareText.ts';

/**
 * What a friend's link opens (#230): the invitation, readable without a setup, for the calendar or, where Weekbeat is
 * used, for the own plan. Nothing is saved before a tap; the answer goes back in the chat.
 */
export function Invitation({ hash, profile }: { hash: string; profile?: Profile }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const heading = useRef<HTMLHeadingElement>(null);
  const [now] = useState(() => localDateTime(new Date()));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => heading.current?.focus(), []);
  const invite = inviteFromHash(hash);
  const first = invite?.starts[0]!.slice(0, 10);
  const last = invite?.starts.at(-1)!.slice(0, 10);
  const [picked, setPicked] = useState('');
  const planned = useLiveQuery(
    async () =>
      profile && first && last
        ? (
            await db.plannedSessions
              .where('[profileId+start]')
              .between([profile.id, first], [profile.id, `${last}U`])
              .toArray()
          ).filter((s) => s.status === 'accepted')
        : [],
    [profile?.id, first, last],
  );

  const title = (
    <h2 id="invite-title" ref={heading} tabIndex={-1}>
      {t('meet.inviteTitle')}
    </h2>
  );
  if (!invite)
    return (
      <section className="stack" aria-labelledby="invite-title">
        {title}
        <p>{t('meet.broken')}</p>
        <div className="actions">
          <a className="btn" href="#/">
            {t('meet.toApp')}
          </a>
        </div>
      </section>
    );

  const activity = activityCatalogue.find((a) => a.id === invite.activityTypeId)!.name[lang];
  const dateFmt = new Intl.DateTimeFormat(localeOf(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dateOf = (iso: string) => dateFmt.format(new Date(`${iso.slice(0, 10)}T12:00`));
  const timeOf = (iso: string) => t('plan.time', { from: iso.slice(11), to: endTime(iso, invite.durationMin) });
  const inPlan = (at: string) =>
    planned?.find((s) => s.start.slice(0, 16) === at && s.activityTypeId === invite.activityTypeId);
  // Several times to choose from (#230): the one taken into the plan is the date from then on; past ones are gone.
  const taken = invite.starts.length > 1 ? invite.starts.find((at) => inPlan(at)?.meet) : undefined;
  const left = taken ? [taken] : invite.starts.filter((at) => at >= now);
  const over = !left.some((at) => at >= now);
  const only = left.length === 1 ? left[0] : invite.starts.length === 1 ? invite.starts[0] : undefined;
  const start = only ?? (left.includes(picked) ? picked : undefined);
  const there = start ? inPlan(start) : undefined;
  const othersOn = (at: string) =>
    (planned ?? [])
      .filter((s) => s !== inPlan(at) && s.start.startsWith(at.slice(0, 10)))
      .map((s) => `${sessionName(s, lang)}, ${s.start.slice(11, 16)}`)
      .join(' · ');

  const tell = async (work: (start: string) => Promise<string | undefined>) => {
    if (!start) {
      setStatus({ ok: false, text: t('meet.pickFirst') });
      return;
    }
    try {
      const text = await work(start);
      setStatus(text ? { ok: true, text } : null);
    } catch {
      setStatus({ ok: false, text: t('meet.inviteFailed') });
    }
  };
  const answer = () =>
    tell(async (start) => {
      const how = await shareText(t('meet.reply', { activity, day: dateOf(start), time: start.slice(11) }));
      return how === 'copied' ? t('meet.copied') : undefined;
    });
  const add = () =>
    tell(async (start) => {
      await addOwnSession(db, profile!.id, {
        activityTypeId: invite.activityTypeId,
        start,
        durationMin: invite.durationMin,
        meet: { ...(invite.from ? { with: invite.from } : {}), ...(invite.where ? { where: invite.where } : {}) },
      });
      return t('meet.added');
    });
  const calendar = () =>
    tell(async (start) => {
      const entry = {
        id: `invite-${start}-${invite.activityTypeId}`,
        title: invite.from ? t('meet.calendarTitle', { activity, name: invite.from }) : activity,
        start,
        durationMin: invite.durationMin,
        ...(invite.where ? { place: invite.where } : {}),
      };
      const result = await saveTextFile(
        `weekbeat-${start.slice(0, 10)}.ics`,
        writeCalendar([entry], { now: new Date(), remindMin: 60 }),
        'text/calendar',
      );
      return result === 'saved' ? t('toCalendar.saved') : undefined;
    });

  return (
    <section className="stack" aria-labelledby="invite-title">
      {title}
      <div className="card invite">
        <p>{invite.from ? t('meet.asks', { name: invite.from }) : t('meet.asksPlain')}</p>
        <h3>{activity}</h3>
        {only && <p>{dateOf(only)}</p>}
        <p>
          {only && `${timeOf(only)} · `}
          {t('today.minutes', { count: invite.durationMin })}
        </p>
        {invite.where && <p>{t('meet.at', { where: invite.where })}</p>}
      </div>
      {over ? (
        <p>{t('meet.over')}</p>
      ) : (
        <>
          {!only && (
            <fieldset className="choices">
              <legend>{t('meet.pick')}</legend>
              {left.map((at) => (
                <label key={at} className="choice">
                  <input
                    type="radio"
                    name="invite-time"
                    checked={start === at}
                    onChange={() => {
                      setPicked(at);
                      setStatus(null);
                    }}
                  />
                  <span>
                    {dateOf(at)}, {timeOf(at)}
                    {othersOn(at) && (
                      <span className="muted small invite-busy">{t('meet.busy', { list: othersOn(at) })}</span>
                    )}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="actions">
            {profile && !there && (
              <button type="button" className="cta" onClick={() => void add()}>
                {t('meet.add')}
              </button>
            )}
            <button type="button" className={profile ? 'ghost' : 'cta'} onClick={() => void calendar()}>
              {t('meet.calendar')}
            </button>
            <button type="button" className="ghost" onClick={() => void answer()}>
              {t('meet.answerYes')}
            </button>
          </div>
          <p role={status && !status.ok ? 'alert' : 'status'} className={status && !status.ok ? 'error' : 'ok'}>
            {status?.text}
          </p>
          {there && status?.text !== t('meet.added') && <p>{t('meet.already')}</p>}
          {only && othersOn(only) && <p className="notice">{t('meet.sameDay', { list: othersOn(only) })}</p>}
          <p className="muted small">{t('meet.answerHint')}</p>
        </>
      )}
      <div className="actions">
        <a className="btn" href={profile ? '#/woche' : '#/'}>
          {t(profile ? 'today.toWeek' : 'meet.toApp')}
        </a>
      </div>
      {!profile && <p className="muted small">{t('meet.what')}</p>}
    </section>
  );
}
