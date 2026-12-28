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
  const day = invite?.start.slice(0, 10);
  const sameDay = useLiveQuery(
    async () =>
      profile && day
        ? (
            await db.plannedSessions
              .where('[profileId+start]')
              .between([profile.id, day], [profile.id, `${day}U`])
              .toArray()
          ).filter((s) => s.status === 'accepted')
        : [],
    [profile?.id, day],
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
  const date = new Intl.DateTimeFormat(localeOf(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${day}T12:00`));
  const over = invite.start < now;
  const there = sameDay?.find(
    (s) => s.start.slice(0, 16) === invite.start && s.activityTypeId === invite.activityTypeId,
  );
  const others = sameDay?.filter((s) => s !== there) ?? [];

  const tell = async (work: () => Promise<string | undefined>) => {
    try {
      const text = await work();
      setStatus(text ? { ok: true, text } : null);
    } catch {
      setStatus({ ok: false, text: t('meet.inviteFailed') });
    }
  };
  const answer = () =>
    tell(async () => {
      const how = await shareText(t('meet.reply', { activity, day: date, time: invite.start.slice(11) }));
      return how === 'copied' ? t('meet.copied') : undefined;
    });
  const add = () =>
    tell(async () => {
      await addOwnSession(db, profile!.id, {
        activityTypeId: invite.activityTypeId,
        start: invite.start,
        durationMin: invite.durationMin,
        meet: { ...(invite.from ? { with: invite.from } : {}), ...(invite.where ? { where: invite.where } : {}) },
      });
      return t('meet.added');
    });
  const calendar = () =>
    tell(async () => {
      const entry = {
        id: `invite-${invite.start}-${invite.activityTypeId}`,
        title: invite.from ? t('meet.calendarTitle', { activity, name: invite.from }) : activity,
        start: invite.start,
        durationMin: invite.durationMin,
        ...(invite.where ? { place: invite.where } : {}),
      };
      const result = await saveTextFile(
        `weekbeat-${day}.ics`,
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
        <p>{date}</p>
        <p>
          {t('plan.time', { from: invite.start.slice(11), to: endTime(invite.start, invite.durationMin) })} ·{' '}
          {t('today.minutes', { count: invite.durationMin })}
        </p>
        {invite.where && <p>{t('meet.at', { where: invite.where })}</p>}
      </div>
      {over ? (
        <p>{t('meet.over')}</p>
      ) : (
        <>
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
          {others.length > 0 && (
            <p className="notice">
              {t('meet.sameDay', {
                list: others.map((s) => `${sessionName(s, lang)}, ${s.start.slice(11, 16)}`).join(' · '),
              })}
            </p>
          )}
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
