import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  NAME_MAX,
  WHERE_MAX,
  setMeet,
  type Lang,
  type Meet,
  type PlannedSession,
  type Profile,
} from '../../core/index.ts';
import { activityCatalogue } from '../../knowledge/index.ts';
import { db } from '../db.ts';
import { isUnnamed } from '../person.ts';
import { localeOf } from '../format.ts';
import { inviteLink } from '../invite.ts';
import { shareText } from '../shareText.ts';

/** "Mit Alex · Stadtpark" on a session; nothing when nobody was asked. */
export function MeetLine({ s }: { s: Pick<PlannedSession, 'meet'> }) {
  const { t } = useTranslation();
  if (!s.meet) return null;
  const { asked, where } = s.meet;
  const who = asked ? t('meet.open') : s.meet.with ? t('meet.with', { name: s.meet.with }) : t('meet.set');
  return <p className="meet">{where ? `${who} · ${where}` : who}</p>;
}

/** Asks a friend along (#230): a message with a link for the share menu, and what they answered. */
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
  onDone: (text: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [where, setWhere] = useState(s.meet?.where ?? place ?? '');
  const [time, setTime] = useState(s.start.slice(11, 16));
  const [named, setNamed] = useState(false);
  const [friend, setFriend] = useState(s.meet?.with ?? '');
  // The person's own words, once they changed the message.
  const [own, setOwn] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string; link?: true } | null>(null);

  const activity = activityCatalogue.find((a) => a.id === s.activityTypeId)?.name[lang] ?? '';
  const day = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(`${s.start.slice(0, 10)}T12:00`),
  );
  const at = where.trim();
  const suggested = [
    t('meet.message', {
      activity: s.booking?.name ?? activity,
      day,
      time,
      count: s.durationMin,
    }),
    ...(at ? [t('meet.messageWhere', { where: at })] : []),
    ...(named ? [t('meet.messageFrom', { name: profile.name })] : []),
  ].join(' ');
  const text = own ?? suggested;
  const link = inviteLink({
    activityTypeId: s.activityTypeId,
    start: `${s.start.slice(0, 10)}T${time}`,
    durationMin: s.durationMin,
    ...(at ? { where: at } : {}),
    ...(named ? { from: profile.name } : {}),
  });
  const meet = (over: Partial<Meet>): Meet => ({ ...(at ? { where: at } : {}), ...over });

  const noTime = () => {
    if (time) return false;
    setStatus({ ok: false, text: t('errors.time') });
    return true;
  };

  const send = async () => {
    if (noTime()) return;
    try {
      const how = await shareText(`${text.trim()}\n${link}`);
      if (how === 'cancelled') return;
      // Asking again about a date that is set changes nothing about it.
      if (!s.meet || s.meet.asked) await setMeet(db, s.id, meet({ asked: true }), time);
      setStatus({ ok: true, text: t(how === 'copied' ? 'meet.copied' : 'meet.sent') });
    } catch {
      setStatus({ ok: false, text: t('meet.failed'), link: true });
    }
  };
  const yes = async (e: FormEvent) => {
    e.preventDefault();
    if (noTime()) return;
    await setMeet(db, s.id, meet({ with: friend }), time);
    onDone(t('meet.saved'));
  };

  return (
    <section className="subcard" aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {t('meet.ask')}
      </h4>
      <div className="field">
        <label htmlFor={`${id}-time`}>{t('manualLog.time')}</label>
        <input id={`${id}-time`} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </div>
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
          rows={3}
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
      <p role={status && !status.ok ? 'alert' : 'status'} className={status && !status.ok ? 'error' : 'ok'}>
        {status?.text}
      </p>
      {status?.link && <p className="invite-link">{link}</p>}

      <form className="meet-answer" onSubmit={(e) => void yes(e)} noValidate>
        <h5>{t('meet.answer')}</h5>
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
    </section>
  );
}
