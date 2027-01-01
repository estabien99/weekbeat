import { useTranslation } from 'react-i18next';
import { healthHold, isPaused, type Aim, type Lang, type Profile } from '../../core/index.ts';
import { AIM_HASH, aimDue, type AimFacts } from '../aim.ts';
import { roomOf } from '../concert.ts';
import { isPlain } from '../plain.ts';
import { hasSetList, onStageNow, songInput, songName, songSoFar } from '../setList.ts';
import { stopName } from '../tour.ts';
import { TourPicture } from './TourCard.tsx';

/** More lamps than this do not fit side by side. */
const MAX_LAMPS = 12;

/**
 * Where the person is on the way to the concert (#384): the room, the small goal that opens the next one, and the
 * whole way. The plain mode says the same without rooms.
 */
export function StageRoom({
  aim,
  title,
  profile,
  today,
  weekStart,
  facts,
}: {
  aim: Aim | undefined;
  /** The goal in words. */
  title: string;
  profile: Profile;
  today: string;
  weekStart: string;
  facts: AimFacts;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const plain = isPlain(profile);
  const words = plain ? 'plain' : 'music';
  if (!hasSetList(aim))
    return (
      <div className="stage-room">
        <p>{t(`room.none.${words}`)}</p>
        <a className="btn" href={AIM_HASH}>
          {t('aim.choose')}
        </a>
      </div>
    );
  const due = aimDue(aim, profile, today, facts);
  const { states, now, fresh } = onStageNow(aim, profile, today, weekStart, facts);
  const room = roomOf(states);
  // What is finished lies behind, in whatever order it was done.
  const way = [...states.filter((s) => s.finished), ...states.filter((s) => !s.finished)];
  const nameOf = (n: number) => stopName(t, n);
  const say = (s: (typeof states)[number]) => songName(s.song, aim, t, lang);
  const done = fresh.at(-1);
  const rests = isPaused(profile, today) || !!healthHold(profile);
  const over = due && due !== 'look' ? due : undefined;
  /** Something to decide on the goal's page first. */
  const next = over
    ? 'room.toGoal'
    : states.length === 0
      ? `setList.offer.${words}`
      : !now && !rests
        ? `setList.encore.${words}`
        : undefined;
  const last = now && states.every((s) => s === now || s.finished);
  return (
    <div className="stage-room">
      <div className={plain ? undefined : 'room-now'}>
        {!plain && <TourPicture stop={room.stop} index={room.index} />}
        <div>
          {!plain && <p>{t('room.here')}</p>}
          {!plain && <h4>{nameOf(room.n)}</h4>}
          {done && <p className="room-fresh">{t(`room.fresh.${words}`, { name: say(done), room: nameOf(room.n) })}</p>}
          {over ? (
            <p>{t(over === 'over' && !aim.went ? 'aim.due.went' : `aim.due.${over}`)}</p>
          ) : states.length === 0 ? (
            <p>{t(`room.noSongs.${words}`)}</p>
          ) : rests ? null : now ? (
            <p>
              {t(plain ? 'room.task.plain' : last ? 'room.task.last' : 'room.task.music', {
                name: say(now),
                room: nameOf(room.n + 1),
              })}
            </p>
          ) : (
            <p>{t(`setList.all.${words}`)}</p>
          )}
        </div>
      </div>
      {now && !rests && !over && (
        <>
          {Number.isInteger(now.target) && now.target > 1 && now.target <= MAX_LAMPS ? (
            <div className="lamps" aria-hidden="true">
              {Array.from({ length: now.target }, (_, i) => (
                <span key={i} className={i < now.done ? 'on' : undefined} />
              ))}
            </div>
          ) : (
            now.target > 1 && (
              <div className="lamp-bar" aria-hidden="true">
                <span style={{ width: `${Math.min(1, now.done / now.target) * 100}%` }} />
              </div>
            )
          )}
          <p className="small">{songSoFar(now, songInput(aim, profile, today, facts), t, lang)}</p>
        </>
      )}
      {next ? (
        <a className="btn" href={AIM_HASH}>
          {t(next)}
        </a>
      ) : (
        <>
          <details className="room-way">
            <summary>{t('room.way')}</summary>
            <ol>
              {way.map((s, i) => (
                <li key={s.song.id} className={s.finished ? 'done' : s === now ? 'now' : undefined}>
                  <span aria-hidden="true">{s.finished ? '✓' : i + 1}</span>
                  <span>
                    <strong>{say(s)}</strong>
                    <span>
                      {[
                        s.finished ? t('setList.done') : s === now ? t('setList.now.plain') : '',
                        plain ? '' : t('room.in', { room: nameOf(i + 1) }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </li>
              ))}
              <li>
                <span aria-hidden="true">★</span>
                <span>
                  <strong>{title}</strong>
                  <span>{t(`room.end.${words}`)}</span>
                </span>
              </li>
            </ol>
          </details>
          <a href={AIM_HASH}>{t('room.change')}</a>
        </>
      )}
    </div>
  );
}

/** A light for every small goal on the way; those of the rooms the person has reached are on. */
export function StageLights({ count, on }: { count: number; on: number }) {
  return (
    <div className="stage-lights" aria-hidden="true">
      {Array.from({ length: Math.max(count, 3) }, (_, i) => (
        <i key={i} className={i < on ? 'on' : undefined} />
      ))}
    </div>
  );
}

/** What the words on the stage mean, in one line each. */
export function HowItWorks({ plain }: { plain: boolean }) {
  const { t } = useTranslation();
  return (
    <details className="stage-how">
      <summary>{t('how.title')}</summary>
      <dl>
        {(plain
          ? (['instruments', 'records', 'week'] as const)
          : (['concert', 'rooms', 'instruments', 'records', 'week'] as const)
        ).map((k) => (
          <div key={k}>
            <dt>{t(`how.${plain ? 'plain' : 'music'}.${k}.name`)}</dt>
            <dd>{t(`how.${plain ? 'plain' : 'music'}.${k}.text`)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
