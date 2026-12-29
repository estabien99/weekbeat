import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getHousehold, isPaused, type Lang, type Profile } from '../../core/index.ts';
import { cablePath } from '../cables.ts';
import { goalOffers, recordText, skillOffers, type CrateRecord } from '../crate.ts';
import { db } from '../db.ts';
import { errorText } from '../errorText.ts';
import { loadJourneyData } from '../journeyData.ts';
import { ROWS, cablesOf, mixerOf, type Wire } from '../mixer.ts';
import { padText } from '../mixerText.ts';
import { JOURNEY_HASH } from '../pathPages.ts';
import { plugIn, plugNotes, pluggable, unplugOf, type Pluggable } from '../plugIn.ts';
import { usePathWorld } from '../practiceData.ts';
import { useDateText } from '../useDateText.ts';
import { JourneyNow } from './JourneyNow.tsx';
import { StepSet } from './StepSet.tsx';

const padOf = (id: string) => `[data-pad="${CSS.escape(id)}"]`;

interface Cable {
  wire: Wire;
  d: string;
}

/** Something was just taken off the mixer, until the person goes on. */
interface Unplugged {
  text: string;
  undo: () => Promise<void>;
  /** The pad it had. */
  pad: string;
}

/**
 * The desk on top of "Entdecken": what the person does feeds what grows, that leads to their goals, and on the way
 * something new opens. A tap on a pad lights its cables and says the same in words; a socket takes something new.
 */
export function Mixer({
  profile,
  today,
  landed,
}: {
  profile: Profile;
  today: string;
  /** A pad to go to: something was just plugged in elsewhere. */
  landed?: { pad: string };
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const dateText = useDateText();
  const id = useId();
  const [picked, setPicked] = useState(landed?.pad);
  /** The record the person looks at in a socket. */
  const [offer, setOffer] = useState<string>();
  const [plugged, setPlugged] = useState(landed?.pad);
  const [unplugged, setUnplugged] = useState<Unplugged>();
  const [error, setError] = useState('');
  const world = usePathWorld(profile);
  const data = useLiveQuery(
    async () => ({ ...(await loadJourneyData(profile.id)), gear: (await getHousehold(db))?.gear }),
    [profile.id],
  );
  const card = useRef<HTMLElement>(null);
  // The button that was used is gone: go on where its effect shows, once that is there.
  const next = useRef<string>(landed && padOf(landed.pad));
  const [seen, setSeen] = useState(landed);
  if (landed !== seen) {
    setSeen(landed);
    setPicked(landed?.pad);
    setPlugged(landed?.pad);
    setOffer(undefined);
    setUnplugged(undefined);
  }
  useEffect(() => {
    if (landed) next.current = padOf(landed.pad);
  }, [landed]);
  useEffect(() => {
    const target = next.current && card.current?.querySelector<HTMLElement>(next.current);
    if (!target) return;
    next.current = undefined;
    target.focus({ preventScroll: true });
    // The display says what happened: keep it in view.
    if (card.current!.getBoundingClientRect().top < 0) card.current!.scrollIntoView();
  });
  if (!world || !data) return null;

  const mixer = mixerOf({ profile, today, world, runs: data.runs, sets: data.sets, gear: data.gear });
  const { pads, wires } = mixer;
  const pad = pads.find((p) => p.id === picked) ?? pads.find((p) => p.id === mixer.first)!;
  const { on, lit } = cablesOf(wires, pad.id);
  const text = (p: (typeof pads)[number]) => padText(p, { t, lang, dateText, profile, world, today });
  const shown = text(pad);
  const names = (ids: string[]) =>
    pads
      .filter((p) => ids.includes(p.id))
      .map((p) => text(p).title)
      .join(', ');
  const from = names(wires.filter((w) => w[1] === pad.id).map((w) => w[0]));
  const to = names(wires.filter((w) => w[0] === pad.id).map((w) => w[1]));
  const socket = pad.kind === 'learn' || pad.kind === 'aim' ? pad.kind : undefined;
  const offers =
    socket === 'learn' ? skillOffers({ profile, ...data }) : socket === 'aim' ? goalOffers(profile, today) : [];
  const record = offers.find((r) => r.id === offer);
  const unplug = unplugOf(pad, profile, today);

  const show = (padId: string) => {
    setPicked(padId);
    setOffer(undefined);
    setPlugged(undefined);
    setUnplugged(undefined);
    setError('');
  };
  const save = async (fn: () => Promise<void>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const choose = (recordId: string | undefined) => {
    setOffer(recordId);
    next.current = '.mixer-acts :is(button, a)';
  };
  const land = (padId: string) => {
    show(padId);
    next.current = padOf(padId);
  };

  const takeOff = async (go: NonNullable<typeof unplug>) => {
    const undo = await go();
    const goal = pad.row === 'goals';
    setUnplugged({
      text: t(goal ? 'mixer.unpluggedGoal' : 'mixer.unplugged', { name: shown.title }),
      undo,
      pad: pad.id,
    });
    setPicked(goal ? 'aim' : pad.kind === 'skill' ? 'learn' : undefined);
    next.current = '[data-undo]';
  };
  const off = unplug && (
    <button type="button" onClick={() => void save(() => takeOff(unplug))}>
      {t('mixer.unplug')}
    </button>
  );

  return (
    <>
      <section ref={card} className="card mixer" aria-labelledby={`${id}-title`}>
        <h3 id={`${id}-title`}>{t('mixer.title')}</h3>
        <p className="muted">{t('mixer.intro')}</p>
        <div className="mixer-lcd">
          {unplugged ? (
            <>
              <p role="status">{unplugged.text}</p>
              <div className="mixer-acts">
                <button
                  type="button"
                  className="main"
                  data-undo
                  onClick={() =>
                    void save(async () => {
                      await unplugged.undo();
                      land(unplugged.pad);
                    })
                  }
                >
                  {t('mixer.undo')}
                </button>
              </div>
            </>
          ) : socket ? (
            <Socket
              kind={socket}
              offers={offers}
              record={record}
              notes={record && pluggable(record) ? plugNotes(record, { t, lang, profile, world, runs: data.runs }) : []}
              paused={isPaused(profile, today)}
              onChoose={choose}
              onPlug={(r) =>
                void save(async () => {
                  const padId = await plugIn(r, profile.id, today);
                  land(padId);
                  setPlugged(padId);
                })
              }
            />
          ) : (
            <>
              <div role="status">
                <p className="mixer-name">{shown.title}</p>
                {plugged === pad.id && <p>{t('mixer.plugged')}</p>}
                {shown.about && <p>{shown.about}</p>}
                {from && <p>{t('mixer.from', { names: from })}</p>}
                {to && <p>{t('mixer.to', { names: to })}</p>}
              </div>
              {pad.kind === 'skill' ? (
                <StepSet profile={profile} today={today}>
                  {off}
                </StepSet>
              ) : (
                (shown.link || off) && (
                  <div className="mixer-acts">
                    {shown.link && <a href={shown.link.href}>{shown.link.label}</a>}
                    {off}
                  </div>
                )
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="mixer-desk">
          <Cables wires={wires} lit={lit} />
          {ROWS.map((row) => {
            const own = pads.filter((p) => p.row === row);
            return (
              own.length > 0 && (
                <div key={row} role="group" aria-labelledby={`${id}-${row}`} className="mixer-row">
                  <p id={`${id}-${row}`}>
                    <span>{t(`mixer.rows.${row}`)}</span>
                  </p>
                  <ul>
                    {own.map((p) => {
                      const { title, sub } = text(p);
                      const look =
                        p.kind === 'learn' || p.kind === 'aim'
                          ? 'open socket'
                          : row === 'opens'
                            ? 'open'
                            : row === 'goals'
                              ? 'goal'
                              : '';
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            data-pad={p.id}
                            className={['mixer-pad', look, on.has(p.id) ? 'on' : ''].filter(Boolean).join(' ')}
                            aria-pressed={p.id === pad.id}
                            onClick={() => show(p.id)}
                          >
                            <span>{title}</span>
                            {sub && <span className="mixer-sub">{sub}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )
            );
          })}
        </div>
      </section>
      {pad.kind === 'skill' && !unplugged && <JourneyNow profile={profile} today={today} />}
    </>
  );
}

/** What an empty socket takes: a few things to choose from, then what the chosen one asks, opens and brings along. */
function Socket({
  kind,
  offers,
  record,
  notes,
  paused,
  onChoose,
  onPlug,
}: {
  kind: 'learn' | 'aim';
  offers: readonly CrateRecord[];
  record?: CrateRecord;
  notes: readonly string[];
  paused: boolean;
  onChoose: (id: string | undefined) => void;
  onPlug: (record: Pluggable) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? 'de') as Lang;
  const shown = record && recordText(record, t, lang);
  // While the plan rests nothing new starts; goals only wait on their page.
  const rests = paused && kind === 'learn';
  return (
    <>
      <div role="status">
        <p className="mixer-name">{shown ? shown.title : t(`mixer.ask.${kind}`)}</p>
        {shown ? (
          <>
            <p>
              {t('crate.does')}: {shown.does}
            </p>
            <p>
              {t('crate.opens')}: {shown.opens}
            </p>
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </>
        ) : (
          <p>{t(rests ? 'mixer.ask.rest' : `mixer.ask.${kind}Text`)}</p>
        )}
      </div>
      {!rests && (
        <div className="mixer-acts">
          {record ? (
            <>
              {pluggable(record) ? (
                <button type="button" className="main" onClick={() => onPlug(record)}>
                  {t('mixer.plugIn')}
                </button>
              ) : (
                <a className="main" href={record.href}>
                  {t('mixer.setUp')}
                </a>
              )}
              <button type="button" onClick={() => onChoose(undefined)}>
                {t('mixer.others')}
              </button>
            </>
          ) : (
            offers.map((r) => (
              <button key={r.id} type="button" onClick={() => onChoose(r.id)}>
                {recordText(r, t, lang).title}
              </button>
            ))
          )}
          {kind === 'learn' && !record && <a href={JOURNEY_HASH}>{t('crate.all')}</a>}
        </div>
      )}
    </>
  );
}

/** The cables between the pads, drawn where the pads really are: they wrap and grow with the text. */
function Cables({ wires, lit }: { wires: readonly Wire[]; lit: (wire: Wire) => boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const [cables, setCables] = useState<Cable[]>([]);
  const key = wires.map((w) => w.join('>')).join(' ');
  useLayoutEffect(() => {
    const desk = svg.current?.parentElement;
    if (!desk) return undefined;
    const draw = () => {
      const at = desk.getBoundingClientRect();
      const boxes = new Map(
        [...desk.querySelectorAll<HTMLElement>('[data-pad]')].map((e) => {
          const { left, right, top, bottom } = e.getBoundingClientRect();
          const box = { left: left - at.left, right: right - at.left, top: top - at.top, bottom: bottom - at.top };
          return [e.dataset.pad, box] as const;
        }),
      );
      setCables(
        key.split(' ').flatMap((k) => {
          const [a, b] = k.split('>') as [string, string];
          const [from, to] = [boxes.get(a), boxes.get(b)];
          return from && to ? [{ wire: [a, b] as const, d: cablePath(from, to, [...boxes.values()]) }] : [];
        }),
      );
    };
    const watch = new ResizeObserver(draw);
    watch.observe(desk);
    for (const e of desk.querySelectorAll('[data-pad]')) watch.observe(e);
    return () => watch.disconnect();
  }, [key]);
  const sorted = [...cables].sort((a, b) => Number(lit(a.wire)) - Number(lit(b.wire)));
  return (
    <svg ref={svg} aria-hidden="true">
      {sorted.map((c) => (
        <path key={c.wire.join('>')} d={c.d} className={lit(c.wire) ? 'lit' : undefined} />
      ))}
    </svg>
  );
}
